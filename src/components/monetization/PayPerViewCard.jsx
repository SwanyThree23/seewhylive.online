import React from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Lock, Users, DollarSign, Calendar, Clock } from 'lucide-react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { startStripeTip, fetchPaymentStates, paymentWithdrawn } from '@/lib/stripeTip';
import SplitBar from '@/components/monetization/SplitBar';
import moment from 'moment';

var GOLD    = '#FFB800';
var CRIMSON = '#FF1564';
var GREEN   = '#00FF88';
var PANEL   = 'rgba(13,6,24,0.95)';
var T       = { fontFamily: 'Barlow Condensed, sans-serif' };

var ACCESS_LABELS = {
  single_event:      'Single Event',
  early_access:      'Early Access',
  exclusive_content: 'Exclusive',
};

var STATUS_CONFIG = {
  upcoming: { bg: 'rgba(255,184,0,0.12)',  border: 'rgba(255,184,0,0.3)',   color: GOLD,    label: 'Upcoming'  },
  live:     { bg: 'rgba(255,32,64,0.12)',  border: 'rgba(255,32,64,0.4)',   color: '#FF2040', label: '🔴 LIVE' },
  ended:    { bg: 'rgba(255,255,255,0.06)', border: 'rgba(255,255,255,0.12)', color: 'rgba(255,255,255,0.35)', label: 'Ended' },
};

export default function PayPerViewCard({ event }) {

  var { data: user } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me(),
  });

  var { data: hasAccess } = useQuery({
    queryKey: ['ppv-access', event.id, user?.id],
    queryFn: async () => {
      var access = await base44.entities.PayPerViewAccess.filter({
        event_id: event.id,
        user_id: user.id,
      });
      if (!access.length) return false;
      // A card purchase that was later refunded or disputed no longer unlocks
      // the event. Older rows with no Stripe payment behind them are kept.
      var txs = await Promise.all(access.map((a) => a.transaction_id
        ? base44.entities.Transaction.filter({ id: a.transaction_id }).then((r) => r[0] || null, () => null)
        : null));
      var sessions = txs.map((t) => (t && t.stripe_session_id) || null);
      if (sessions.some((id) => !id)) return true;
      var states = await fetchPaymentStates(sessions);
      return sessions.some((id) => !paymentWithdrawn(states[id]));
    },
    enabled: !!user,
  });

  // Card through Stripe Checkout: 90% to the host, 10% platform fee. Access is
  // granted only after Stripe confirms the payment (src/lib/stripeTip.js).
  var purchaseAccessMutation = useMutation({
    mutationFn: async () => {
      if (!(user && user.id)) throw new Error('Sign in to buy access');
      var rooms = await base44.entities.Room.filter({ id: event.room_id });
      var hostId = rooms && rooms[0] && rooms[0].host_id;
      if (!hostId) throw new Error("Could not find this event's host");
      return startStripeTip({
        creatorId: hostId,
        roomId: event.room_id,
        amountUsd: Number(event.price),
        kind: 'ppv',
        itemId: event.id,
        label: event.title || 'Pay-per-view',
        sender: { id: user.id, full_name: user.full_name },
      });
    },
    onError: (err) => toast.error((err && err.message) || 'Could not start checkout'),
  });

  var statusColors = {
    upcoming: 'bg-[#FFB800]/12 text-[#FF1564]',
    live: 'bg-red-100 text-red-800 animate-pulse',
    ended: 'bg-gray-100 text-gray-800',
  };

  var accessTypeLabels = {
    single_event: 'Single Event',
    early_access: 'Early Access',
    exclusive_content: 'Exclusive Content',
  };

  var isSoldOut = event.max_participants && event.current_participants >= event.max_participants;

  return (
    <motion.div
      whileHover={{ y: -5 }}
      transition={{ duration: 0.2 }}
    >
      <Card className="overflow-hidden">
        {event.thumbnail_url && (
          <div className="relative h-48 overflow-hidden">
            <img
              src={event.thumbnail_url}
              alt={event.title}
              className="w-full h-full object-cover"
            />
            {!hasAccess && (
              <div className="absolute inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center">
                <Lock className="w-12 h-12 text-white" />
              </div>
            )}
            <Badge className={`absolute top-3 right-3 ${statusColors[event.status]}`}>
              {event.status === 'live' ? '🔴 LIVE' : event.status.toUpperCase()}
            </Badge>
          </div>
        )}
        
        <CardHeader>
          <div className="flex items-start justify-between">
            <div className="flex-1">
              <CardTitle className="text-lg mb-2">{event.title}</CardTitle>
              <Badge variant="outline">{accessTypeLabels[event.access_type]}</Badge>
            </div>
            <div className="text-right">
              <p className="text-2xl font-bold text-primary">${event.price}</p>
              {hasAccess && (
                <Badge className="mt-1 bg-[#00FF88]/15 text-[#00FF88]">
                  Purchased
                </Badge>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground line-clamp-2">
            {event.description}
          </p>

          <div className="space-y-2 text-sm">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Calendar className="w-4 h-4" />
              <span>{moment(event.event_date).format('MMM D, YYYY')}</span>
            </div>
            <div className="flex items-center gap-2 text-muted-foreground">
              <Clock className="w-4 h-4" />
              <span>{moment(event.event_date).format('h:mm A')}</span>
              {event.duration_minutes && (
                <span>• {event.duration_minutes} min</span>
              )}
            </div>
            <div className="flex items-center gap-2 text-muted-foreground">
              <Users className="w-4 h-4" />
              <span>
                {event.current_participants} attending
                {event.max_participants && ` / ${event.max_participants}`}
              </span>
            </div>
          </div>

          {!hasAccess && !isSoldOut && Number(event.price) > 0 && (
            <SplitBar amount={Number(event.price)} creatorName="the host" />
          )}

          {!hasAccess ? (
            <Button
              onClick={() => purchaseAccessMutation.mutate()}
              disabled={isSoldOut || purchaseAccessMutation.isPending}
              className="w-full"
            >
              {isSoldOut ? (
                'Sold Out'
              ) : (
                <>
                  <DollarSign className="w-4 h-4 mr-2" />
                  {purchaseAccessMutation.isPending ? 'Opening checkout…' : 'Get access · $' + event.price}
                </>
              )}
            </Button>
          ) : (
            <Button className="w-full" variant="secondary">
              Join Event
            </Button>
          )}
        </CardContent>
      </Card>
    </motion.div>
  );
}