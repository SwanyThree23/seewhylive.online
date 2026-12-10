import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from "@/components/ui/button";
import { DollarSign, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { startStripeTip } from '@/lib/stripeTip';
import SplitBar from '@/components/monetization/SplitBar';
import confetti from 'canvas-confetti';

export default function QuickTip({ recipientId, recipientName, onTipSent }) {
  var [selectedAmount, setSelectedAmount] = useState(null);
  var [pendingAmount, setPendingAmount] = useState(null);
  var queryClient = useQueryClient();

  var quickAmounts = [1, 5, 10, 25, 50, 100];

  var tipMutation = useMutation({
    mutationFn: async (amount) => {
      // Card through Stripe Checkout; recorded once Stripe confirms (lib/stripeTip.js).
      var me = await base44.auth.me();
      return startStripeTip({ creatorId: recipientId, creatorName: recipientName, amountUsd: amount, kind: 'tip', label: 'Tip', sender: me });
    },
    onError: (err) => { setPendingAmount(null); setSelectedAmount(null); toast.error((err && err.message) || 'Tip failed. Please try again.'); },
    onSuccess: ({ transaction, pointsEarned, amount }) => {
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['loyalty'] });
      
      // Confetti effect
      confetti({
        particleCount: 100,
        spread: 70,
        origin: { y: 0.6 }
      });

      toast.success(`Tipped $${amount}! +${pointsEarned} loyalty points 🎉`);
      setPendingAmount(null);
      setSelectedAmount(null);
      onTipSent?.();
    },
  });

  return (
    <div className="flex flex-col gap-2">
    <div className="flex items-center gap-2 flex-wrap">
      {quickAmounts.map((amount) => (
        <Button
          key={amount}
          size="sm"
          variant={selectedAmount === amount ? "default" : "outline"}
          onClick={() => {
            setSelectedAmount(amount);
            setPendingAmount(amount);
            tipMutation.mutate(amount);
          }}
          disabled={tipMutation.isPending}
          className="flex items-center gap-1"
        >
          {pendingAmount === amount ? <Loader2 className="w-3 h-3 animate-spin" /> : <DollarSign className="w-3 h-3" />}
          {amount}
        </Button>
      ))}
    </div>
    <SplitBar creatorName={recipientName} />
    </div>
  );
}