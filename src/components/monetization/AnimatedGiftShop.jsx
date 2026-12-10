import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Gift, Sparkles, Heart, PartyPopper, Laugh, Crown } from 'lucide-react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { startStripeTip } from '@/lib/stripeTip';
import SplitBar from '@/components/monetization/SplitBar';

export default function AnimatedGiftShop({ recipientId, roomId, onClose }) {
  var [selectedGift, setSelectedGift] = useState(null);
  var [category, setCategory] = useState('all');

  var { data: gifts = [] } = useQuery({
    queryKey: ['animated-gifts', category],
    queryFn: async () => {
      var filter = category === 'all' ? { is_active: true } : { is_active: true, category };
      return await base44.entities.AnimatedGift.filter(filter, 'price');
    },
  });

  var { data: user } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me(),
  });

  var sendGiftMutation = useMutation({
    // Card through Stripe Checkout: 90% to the creator. The gift is recorded and
    // shown on stream once Stripe confirms the payment (src/lib/stripeTip.js).
    mutationFn: async (gift) => {
      if (!user?.id) throw new Error('Sign in to send gifts');
      if (!recipientId) throw new Error('No creator to send this gift to');
      return startStripeTip({
        creatorId: recipientId,
        roomId: roomId,
        amountUsd: Number(gift.price),
        kind: 'gift',
        label: (gift.emoji ? gift.emoji + ' ' : '') + (gift.name || 'Gift'),
        sender: { id: user.id, full_name: user.full_name },
      });
    },
    onError: (err) => toast.error((err && err.message) || 'Gift failed to send. Please try again.'),
  });

  var categories = [
    { id: 'all', label: 'All Gifts', icon: Gift },
    { id: 'hearts', label: 'Hearts', icon: Heart },
    { id: 'celebration', label: 'Celebration', icon: PartyPopper },
    { id: 'appreciation', label: 'Appreciation', icon: Sparkles },
    { id: 'humor', label: 'Humor', icon: Laugh },
    { id: 'special', label: 'Special', icon: Crown },
  ];

  var rarityColors = {
    common: 'bg-gray-100 text-gray-800',
    rare: 'bg-blue-100',
    epic: 'bg-[#8B5CF6] text-[#8B5CF6]',
    legendary: 'bg-yellow-100 text-yellow-800',
  };

  var rarityStyles = {
    rare: { color: '#5B7FA6' },
  };

  return (
    <div className="max-w-4xl">
      <div className="mb-6">
        <h2 className="text-2xl font-bold mb-2">Send an Animated Gift</h2>
        <p className="text-muted-foreground">
          Make someone's day with a special animated gift
        </p>
      </div>

      {/* Category Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-4 mb-4">
        {categories.map(({ id, label, icon: Icon }) => (
          <Button
            key={id}
            variant={category === id ? 'default' : 'outline'}
            size="sm"
            onClick={() => setCategory(id)}
            className="shrink-0"
          >
            <Icon className="w-4 h-4 mr-2" />
            {label}
          </Button>
        ))}
      </div>

      {/* Gifts Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6 max-h-[400px] overflow-y-auto">
        {gifts.map((gift) => (
          <motion.div
            key={gift.id}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
          >
            <Card
              className={`cursor-pointer transition-all ${
                selectedGift?.id === gift.id
                  ? 'ring-2 ring-primary'
                  : 'hover:shadow-lg'
              }`}
              onClick={() => setSelectedGift(gift)}
            >
              <CardContent className="p-4 text-center">
                <div className="w-full h-24 mb-3 bg-muted rounded-lg flex items-center justify-center overflow-hidden">
                  {gift.animation_url ? (
                    <img
                      src={gift.thumbnail_url || gift.animation_url}
                      alt={gift.name}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <Gift className="w-12 h-12 text-muted-foreground" />
                  )}
                </div>
                <h3 className="font-semibold text-sm mb-1">{gift.name}</h3>
                <div className="flex items-center justify-between gap-2">
                  <Badge className={rarityColors[gift.rarity]} style={rarityStyles[gift.rarity]} variant="secondary">
                    {gift.rarity}
                  </Badge>
                  <p className="font-bold text-primary">${gift.price}</p>
                </div>
                {gift.is_limited && (
                  <Badge variant="destructive" className="mt-2 text-xs">
                    Limited
                  </Badge>
                )}
              </CardContent>
            </Card>
          </motion.div>
        ))}
      </div>

      {gifts.length === 0 && (
        <div className="text-center py-12">
          <Gift className="w-16 h-16 mx-auto text-muted-foreground mb-4 opacity-50" />
          <p className="text-muted-foreground">No gifts in this category</p>
        </div>
      )}

      {/* Selected Gift Preview */}
      {selectedGift && (
        <Card className="bg-gradient-to-br from-[#0D1022] to-[#0F1428]">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 bg-white rounded-lg flex items-center justify-center">
                  {selectedGift.thumbnail_url ? (
                    <img
                      src={selectedGift.thumbnail_url}
                      alt={selectedGift.name}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <Gift className="w-8 h-8 text-[#FF1564]" />
                  )}
                </div>
                <div>
                  <h3 className="font-bold text-lg">{selectedGift.name}</h3>
                  <p className="text-sm text-muted-foreground">
                    {selectedGift.description}
                  </p>
                  <p className="text-sm text-muted-foreground mt-1">
                    Sent {selectedGift.times_sent} times
                  </p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-2xl font-bold text-primary">
                  ${selectedGift.price}
                </p>
                <Button
                  onClick={() => sendGiftMutation.mutate(selectedGift)}
                  disabled={sendGiftMutation.isPending}
                  className="mt-2"
                >
                  <Gift className="w-4 h-4 mr-2" />
                  Send Gift
                </Button>
              </div>
            </div>
            {Number(selectedGift.price) > 0 && <SplitBar amount={Number(selectedGift.price)} style={{ marginTop: 12 }} />}
          </CardContent>
        </Card>
      )}
    </div>
  );
}