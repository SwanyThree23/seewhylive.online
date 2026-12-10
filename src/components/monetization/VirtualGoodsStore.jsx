import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ShoppingBag, Sparkles } from 'lucide-react';
import { startStripeTip } from '@/lib/stripeTip';
import SplitBar from '@/components/monetization/SplitBar';

var rarityStyles = {
  common:    { background: 'rgba(107,114,128,0.15)', color: '#9ca3af', border: '1px solid rgba(107,114,128,0.3)' },
  rare:      { background: 'rgba(59,130,246,0.15)',  color: '#60a5fa', border: '1px solid rgba(59,130,246,0.3)' },
  epic:      { background: 'rgba(255,184,0,0.15)',  color: '#8B5CF6', border: '1px solid rgba(255,184,0,0.3)' },
  legendary: { background: 'rgba(245,158,11,0.15)',  color: '#fbbf24', border: '1px solid rgba(245,158,11,0.3)' },
};

var TABS = ['all', 'badge', 'emoji', 'theme', 'effect', 'frame'];

export default function VirtualGoodsStore({ userId, roomId, hostId }) {
  var [selectedType, setSelectedType] = useState('all');

  var { data: goods = [], isLoading } = useQuery({
    queryKey: ['virtualGoods', selectedType],
    queryFn: async () => {
      var allGoods = await base44.entities.VirtualGood.list();
      return selectedType === 'all'
        ? allGoods.filter(g => g.is_active)
        : allGoods.filter(g => g.is_active && g.type === selectedType);
    },
  });

  var { data: inventory = [] } = useQuery({
    queryKey: ['userInventory', userId],
    queryFn: () => base44.entities.UserInventory.filter({ user_id: userId }),
  });

  // In a room, fans see where the money goes; the host buying in their own
  // room (or anyone outside a room) is a platform sale and shows no split.
  // Pages that load their room from the server pass hostId; otherwise the
  // Base44 Room record names the host.
  var { data: lookedUpHost = '' } = useQuery({
    queryKey: ['storeRoomHost', roomId],
    enabled: !!roomId && !hostId,
    queryFn: async () => {
      var rooms = await base44.entities.Room.filter({ id: roomId }).catch(() => []);
      return (rooms && rooms[0] && rooms[0].host_id) || '';
    },
  });
  var roomHostId = hostId || lookedUpHost;
  var paysCreator = !!roomId && !!roomHostId && roomHostId !== userId;

  // Paid by card through Stripe Checkout. Bought inside a creator's room, the
  // room's host gets 90% (10% platform), like a gift. Bought anywhere else (or
  // by the host in their own room) it is the platform's sale. The item lands in
  // the inventory only once Stripe confirms the payment (src/lib/stripeTip.js).
  var purchaseMutation = useMutation({
    mutationFn: async ({ good }) => {
      if (!userId) throw new Error('Sign in to buy');
      var me = await base44.auth.me().catch(() => null);
      var host = roomHostId;
      if (roomId && !host) {
        var rooms = await base44.entities.Room.filter({ id: roomId }).catch(() => []);
        host = (rooms && rooms[0] && rooms[0].host_id) || '';
      }
      var toCreator = !!roomId && !!host && host !== userId;
      return startStripeTip({
        creatorId: toCreator ? host : '',
        roomId: roomId || '',
        amountUsd: Number(good.price),
        kind: 'virtual_good',
        platformOnly: !toCreator,
        itemId: good.id,
        label: good.name || 'Store item',
        sender: { id: userId, full_name: me && me.full_name },
      });
    },
    onError: (err) => {
      toast.error((err && err.message) || 'Purchase failed');
    },
  });

  var isOwned = (goodId) => inventory.some(item => item.virtual_good_id === goodId);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, fontFamily: 'Barlow Condensed, sans-serif' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <ShoppingBag style={{ width: 24, height: 24, color: '#fff' }} />
        <h2 style={{ fontSize: 24, fontWeight: 700, color: '#fff', margin: 0 }}>Virtual Goods Store</h2>
      </div>

      {/* Tab bar */}
      <div style={{ display: 'flex', gap: 0, background: 'rgba(255,255,255,0.05)', borderRadius: 8, padding: 4, flexWrap: 'wrap' }}>
        {TABS.map(tab => (
          <button
            key={tab}
            onClick={() => setSelectedType(tab)}
            style={{
              padding: '6px 16px', borderRadius: 6, border: 'none', cursor: 'pointer',
              background: selectedType === tab ? 'rgba(255,184,0,0.2)' : 'transparent',
              color: selectedType === tab ? '#FFB800' : 'rgba(255,255,255,0.5)',
              fontSize: 13, fontWeight: selectedType === tab ? 700 : 400,
              fontFamily: 'Barlow Condensed, sans-serif', textTransform: 'capitalize',
            }}
          >
            {tab === 'all' ? 'All Items' : tab.charAt(0).toUpperCase() + tab.slice(1) + 's'}
          </button>
        ))}
      </div>

      <div style={{ marginTop: 8 }}>
        {isLoading ? (
          <div style={{ textAlign: 'center', padding: '48px 0', color: 'rgba(255,255,255,0.4)' }}>Loading items...</div>
        ) : goods.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '48px 0', color: 'rgba(255,255,255,0.4)' }}>No items available</div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 16 }}>
            {goods.map((good) => (
              <div key={good.id} style={{ borderRadius: 12, background: 'rgba(3,3,10,0.95)', border: '1px solid rgba(255,255,255,0.1)', overflow: 'hidden' }}>
                <div style={{ padding: '16px 16px 8px' }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                        <span style={{ fontSize: 16, fontWeight: 900, color: '#fff' }}>{good.name}</span>
                        {good.is_limited && <Sparkles style={{ width: 16, height: 16, color: '#FFB800' }} />}
                      </div>
                      <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.5)', marginBottom: 8 }}>{good.description}</p>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    {good.rarity && (
                      <span style={{ fontSize: 10, fontWeight: 900, padding: '2px 8px', borderRadius: 99, textTransform: 'capitalize', ...(rarityStyles[good.rarity] || rarityStyles.common) }}>
                        {good.rarity}
                      </span>
                    )}
                    {good.is_limited && good.stock !== undefined && (
                      <span style={{ fontSize: 10, fontWeight: 900, padding: '2px 8px', borderRadius: 99, background: 'rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.5)', border: '1px solid rgba(255,255,255,0.1)' }}>
                        {good.stock} left
                      </span>
                    )}
                  </div>
                </div>

                {good.image_url && (
                  <div style={{ padding: '0 16px 8px' }}>
                    <img src={good.image_url} alt={good.name} style={{ width: '100%', height: 128, objectFit: 'cover', borderRadius: 8 }} />
                  </div>
                )}

                <div style={{ padding: '8px 16px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>${good.price}</span>
                  {isOwned(good.id) ? (
                    <span style={{ fontSize: 10, fontWeight: 900, padding: '2px 8px', borderRadius: 99, background: 'rgba(255,184,0,0.15)', color: '#FFB800', border: '1px solid rgba(255,184,0,0.3)' }}>
                      Owned
                    </span>
                  ) : (
                    <button
                      onClick={() => purchaseMutation.mutate({ good })}
                      disabled={purchaseMutation.isPending || (good.is_limited && good.stock === 0)}
                      style={{ padding: '6px 14px', background: 'rgba(255,184,0,0.15)', border: '1px solid rgba(255,184,0,0.3)', borderRadius: 8, color: '#FFB800', fontSize: 13, fontWeight: 700, cursor: (purchaseMutation.isPending || (good.is_limited && good.stock === 0)) ? 'not-allowed' : 'pointer', opacity: (purchaseMutation.isPending || (good.is_limited && good.stock === 0)) ? 0.5 : 1, fontFamily: 'Barlow Condensed, sans-serif' }}
                    >
                      {purchaseMutation.isPending ? 'Opening checkout…' : 'Buy · $' + good.price}
                    </button>
                  )}
                </div>

                {paysCreator && !isOwned(good.id) && Number(good.price) > 0 && (
                  <SplitBar amount={Number(good.price)} creatorName="the host" style={{ padding: '0 16px 16px', marginTop: -8 }} />
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}