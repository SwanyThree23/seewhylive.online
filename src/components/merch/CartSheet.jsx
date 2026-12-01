import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ShoppingCart, X, Minus, Plus, Trash2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

var GOLD = '#D4AF37';
var CREAM = '#F0E8D4';
var CREATOR_SHARE = 0.9;
var T = { fontFamily: 'Barlow Condensed, sans-serif' };

export default function CartSheet({ open, onClose, cart, user }) {
  var [placing, setPlacing] = useState(false);
  var queryClient = useQueryClient();

  async function checkout() {
    if (!user || !cart || cart.lines.length === 0 || placing) return;
    setPlacing(true);
    try {
      var payloads = cart.lines.map(function (line) {
        var total = Math.floor(line.item.price_usd * line.qty * 100) / 100;
        return {
          buyer_id: user.id,
          buyer_name: user.full_name || user.email || 'Fan',
          creator_id: line.item.creator_id,
          item_id: line.item.id,
          item_name: line.item.name,
          quantity: line.qty,
          size: '',
          total_usd: total,
          creator_payout: Math.floor(total * CREATOR_SHARE * 100) / 100,
          platform_cut: Math.floor(total * (1 - CREATOR_SHARE) * 100) / 100,
          status: 'pending',
        };
      });
      await base44.entities.MerchandiseOrder.bulkCreate(payloads);
      cart.clear();
      queryClient.invalidateQueries(['merch-orders']);
      queryClient.invalidateQueries(['merch-items']);
      toast.success('Order placed — ' + payloads.length + ' item(s)');
      onClose();
    } catch (error) {
      toast.error('Checkout failed — please try again');
    } finally {
      setPlacing(false);
    }
  }

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 80,
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
            background: 'rgba(3,3,10,0.74)',
            backdropFilter: 'blur(4px)',
          }}
        >
          <motion.div
            initial={{ y: 460 }}
            animate={{ y: 0 }}
            exit={{ y: 460 }}
            transition={{ type: 'spring', damping: 30, stiffness: 300 }}
            onClick={function (e) {
              e.stopPropagation();
            }}
            style={{
              width: '100%',
              maxWidth: 520,
              maxHeight: '82vh',
              overflowY: 'auto',
              borderTopLeftRadius: 22,
              borderTopRightRadius: 22,
              background: '#080B18',
              border: '1px solid rgba(212,175,55,0.25)',
              padding: '16px 16px 24px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <ShoppingCart style={{ width: 16, height: 16, color: GOLD }} />
                <p style={{ fontSize: 15, fontWeight: 900, color: CREAM, textTransform: 'uppercase', letterSpacing: '0.06em', ...T }}>
                  Your Cart
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close cart"
                style={{
                  width: 44,
                  height: 44,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: 12,
                  border: '1px solid rgba(255,255,255,0.1)',
                  background: 'transparent',
                  color: 'rgba(240,232,212,0.5)',
                  cursor: 'pointer',
                }}
              >
                <X style={{ width: 16, height: 16 }} />
              </button>
            </div>

            {cart.lines.length === 0 ? (
              <p style={{ padding: '28px 0', textAlign: 'center', fontSize: 12, color: 'rgba(240,232,212,0.35)', ...T }}>
                Your cart is empty — tap a product tag on a clip to add one.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {cart.lines.map(function (line) {
                  return (
                    <div
                      key={line.item.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        padding: 8,
                        borderRadius: 14,
                        background: 'rgba(255,255,255,0.03)',
                        border: '1px solid rgba(255,255,255,0.07)',
                      }}
                    >
                      <div
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 10,
                          overflow: 'hidden',
                          flexShrink: 0,
                          background: 'rgba(255,255,255,0.05)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 18,
                        }}
                      >
                        {line.item.image_url ? (
                          <img
                            src={line.item.image_url}
                            alt={line.item.name}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        ) : (
                          <span>🛍</span>
                        )}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p
                          style={{
                            fontSize: 12,
                            fontWeight: 900,
                            color: CREAM,
                            textTransform: 'uppercase',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            ...T,
                          }}
                        >
                          {line.item.name}
                        </p>
                        <p style={{ fontSize: 12, fontWeight: 900, color: GOLD, fontFamily: 'Orbitron, monospace' }}>
                          ${Math.floor(line.item.price_usd * line.qty * 100) / 100}
                        </p>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
                        <button
                          type="button"
                          onClick={function () {
                            cart.setQty(line.item.id, line.qty - 1);
                          }}
                          aria-label={'Remove one ' + line.item.name}
                          style={{
                            width: 32,
                            height: 32,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            borderRadius: 8,
                            border: '1px solid rgba(255,255,255,0.1)',
                            background: 'transparent',
                            color: CREAM,
                            cursor: 'pointer',
                          }}
                        >
                          <Minus style={{ width: 12, height: 12 }} />
                        </button>
                        <span style={{ minWidth: 20, textAlign: 'center', fontSize: 12, fontWeight: 900, color: CREAM }}>
                          {line.qty}
                        </span>
                        <button
                          type="button"
                          onClick={function () {
                            cart.setQty(line.item.id, line.qty + 1);
                          }}
                          aria-label={'Add one ' + line.item.name}
                          style={{
                            width: 32,
                            height: 32,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            borderRadius: 8,
                            border: '1px solid rgba(255,255,255,0.1)',
                            background: 'transparent',
                            color: CREAM,
                            cursor: 'pointer',
                          }}
                        >
                          <Plus style={{ width: 12, height: 12 }} />
                        </button>
                        <button
                          type="button"
                          onClick={function () {
                            cart.remove(line.item.id);
                          }}
                          aria-label={'Remove ' + line.item.name}
                          style={{
                            width: 32,
                            height: 32,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            borderRadius: 8,
                            border: 'none',
                            background: 'transparent',
                            color: 'rgba(255,26,60,0.6)',
                            cursor: 'pointer',
                          }}
                        >
                          <Trash2 style={{ width: 13, height: 13 }} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginTop: 14,
                paddingTop: 12,
                borderTop: '1px solid rgba(255,255,255,0.08)',
              }}
            >
              <p style={{ fontSize: 12, color: 'rgba(240,232,212,0.45)', ...T }}>Total</p>
              <p style={{ fontSize: 18, fontWeight: 900, color: GOLD, fontFamily: 'Orbitron, monospace' }}>
                ${cart.total}
              </p>
            </div>

            <button
              type="button"
              onClick={checkout}
              disabled={cart.lines.length === 0 || placing}
              style={{
                width: '100%',
                minHeight: 48,
                marginTop: 12,
                borderRadius: 14,
                border: 'none',
                background: cart.lines.length === 0 ? 'rgba(212,175,55,0.15)' : 'linear-gradient(90deg, #800020, ' + GOLD + ')',
                color: cart.lines.length === 0 ? 'rgba(240,232,212,0.35)' : '#07050A',
                fontSize: 13,
                fontWeight: 900,
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                cursor: cart.lines.length === 0 ? 'default' : 'pointer',
                ...T,
              }}
            >
              {placing ? 'Placing order…' : 'Checkout'}
            </button>
            <p style={{ marginTop: 8, textAlign: 'center', fontSize: 10, color: 'rgba(240,232,212,0.3)', ...T }}>
              90% goes to the creator · 10% platform fee
            </p>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}