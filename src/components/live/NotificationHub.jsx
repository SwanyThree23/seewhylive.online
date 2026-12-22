import { useNavigate } from 'react-router-dom';
import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { X, Bell, CheckCircle2, Zap, Users, Target, Trophy, Gift, Heart, Star, Radio, Check } from 'lucide-react';
import { isSafeUrl } from '@/lib/security';
var G = '#FFB800';
var BG = '#03030A';
var PANEL = '#07070F';
var BORDER = 'rgba(255,184,0,0.18)';
var ICON_MAP = {
  poll_created: <Target className="w-4 h-4" />,
  poll_closed: <CheckCircle2 className="w-4 h-4" />,
  raid_incoming: <Users className="w-4 h-4" />,
  raid_outgoing: <Zap className="w-4 h-4" />,
  engagement_milestone: <Trophy className="w-4 h-4" />,
  tip: <Heart className="w-4 h-4" style={{
    color: '#FF2040'
  }} />,
  love_tap: <Heart className="w-4 h-4" style={{
    color: '#FF2040'
  }} />,
  gift: <Gift className="w-4 h-4" style={{
    color: '#FFB800'
  }} />,
  subscription: <Star className="w-4 h-4" style={{
    color: '#FFB800'
  }} />,
  live_started: <Radio className="w-4 h-4" style={{
    color: '#FF2040'
  }} />,
  system: <Bell className="w-4 h-4" />
};
var CATEGORY_TYPES = {
  tips: ['tip', 'love_tap', 'gift'],
  subs: ['subscription'],
  live: ['live_started', 'raid_incoming', 'raid_outgoing'],
  system: ['poll_created', 'poll_closed', 'engagement_milestone', 'system']
};
var PRIORITY_COLORS = {
  low: 'rgba(100,116,139,0.1)',
  normal: 'rgba(255,184,0,0.1)',
  high: 'rgba(255,140,0,0.15)',
  urgent: 'rgba(255,32,64,0.15)'
};
var PRIORITY_BORDERS = {
  low: 'rgba(100,116,139,0.2)',
  normal: `${G}20`,
  high: 'rgba(255,140,0,0.3)',
  urgent: 'rgba(255,32,64,0.4)'
};
function timeAgo(dateStr) {
  if (!dateStr) return '';
  var diff = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}
export default function NotificationHub() {
  var navigate = useNavigate();
  var [open, setOpen] = useState(false);
  var [category, setCategory] = useState(function () {
    try {
      return localStorage.getItem('notif_category') || 'all';
    } catch {
      return 'all';
    }
  });
  var [ringing, setRinging] = useState(false);
  var prevUnread = useRef(0);
  var queryClient = useQueryClient();

  // Fetch current user
  var {
    data: user
  } = useQuery({
    queryKey: ['currentUser'],
    queryFn: function () {
      return base44.auth.me();
    }
  });

  // Fetch unread notifications
  var {
    data: notifications
  } = useQuery({
    queryKey: ['notifications', user && user.id],
    queryFn: function () {
      return user ? base44.entities.Notification.filter({
        user_id: user.id
      }, '-created_date', 20) : Promise.resolve([]);
    },
    enabled: !!user,
    refetchInterval: 5000
  });

  // Mark as read
  var markReadMutation = useMutation({
    mutationFn: function (id) {
      return base44.entities.Notification.update(id, {
        is_read: true
      });
    },
    onMutate: async function (id) {
      await queryClient.cancelQueries({
        queryKey: ['notifications', user && user.id]
      });
      var prev = queryClient.getQueryData(['notifications', user && user.id]);
      queryClient.setQueryData(['notifications', user && user.id], function (old) {
        return (old || []).map(function (n) {
          return n.id === id ? {
            ...n,
            is_read: true
          } : n;
        });
      });
      return {
        prev
      };
    },
    onSuccess: function () {
      return queryClient.invalidateQueries({
        queryKey: ['notifications', user && user.id]
      });
    },
    onError: function (_err, _id, context) {
      if ((context && context.prev) !== undefined) queryClient.setQueryData(['notifications', user && user.id], context.prev);
      toast.error('Failed to mark notification as read.');
    }
  });

  // Delete notification
  var deleteMutation = useMutation({
    mutationFn: async function (id) {
      await base44.entities.Notification.delete(id);
      queryClient.invalidateQueries({
        queryKey: ['notifications', user && user.id]
      });
    },
    onError: function () {
      return toast.error('Failed to delete notification.');
    }
  });

  // Mark all read
  var markAllMutation = useMutation({
    mutationFn: async function () {
      var unread = notifications && notifications.filter(function (n) {
        return !n.is_read;
      }) || [];
      await Promise.all(unread.map(function (n) {
        return base44.entities.Notification.update(n.id, {
          is_read: true
        });
      }));
    },
    onMutate: async function () {
      await queryClient.cancelQueries({
        queryKey: ['notifications', user && user.id]
      });
      var prev = queryClient.getQueryData(['notifications', user && user.id]);
      queryClient.setQueryData(['notifications', user && user.id], function (old) {
        return (old || []).map(function (n) {
          return {
            ...n,
            is_read: true
          };
        });
      });
      return {
        prev
      };
    },
    onSuccess: function () {
      return queryClient.invalidateQueries({
        queryKey: ['notifications', user && user.id]
      });
    },
    onError: function (_err, _vars, context) {
      if ((context && context.prev) !== undefined) queryClient.setQueryData(['notifications', user && user.id], context.prev);
      toast.error('Failed to mark all as read.');
    }
  });
  var unreadCount = notifications && notifications.filter(function (n) {
    return !n.is_read;
  }).length || 0;

  // Bell shake on new notifications
  useEffect(function () {
    if ((unreadCount || 0) > (prevUnread.current || 0) && !open) {
      setRinging(true);
      setTimeout(function () {
        return setRinging(false);
      }, 800);
    }
    prevUnread.current = unreadCount || 0;
  }, [unreadCount, open]);
  var filtered = notifications && notifications.filter(function (n) {
    if (category === 'all') return true;
    var types = CATEGORY_TYPES[category] || [];
    return types.includes(n.type);
  }) || [];
  var handleNotificationClick = function (notif) {
    if (!notif.is_read) {
      markReadMutation.mutate(notif.id);
    }
    if (notif.link && isSafeUrl(notif.link)) {
      // In-app links use the router so Back returns here; anything else
      // (another site) still opens with a full page load.
      if (/^\/(?!\/)/.test(notif.link)) { setOpen(false); navigate(notif.link); } else { window.location.href = notif.link; }
    }
  };
  return <>
      {/* Bell Icon */}
      <motion.button onClick={function () {
      return setOpen(!open);
    }} aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`} className="relative w-11 h-11 rounded-lg flex items-center justify-center transition-all" style={{
      background: open ? `${G}15` : 'rgba(255,255,255,0.05)',
      border: `1px solid ${open ? G + '30' : 'rgba(255,255,255,0.08)'}`
    }} animate={ringing ? {
      rotate: [0, -15, 15, -10, 10, -5, 5, 0]
    } : {}} transition={ringing ? {
      duration: 0.6
    } : {}} whileHover={{
      scale: 1.05
    }} whileTap={{
      scale: 0.95
    }}>
        <Bell className="w-4 h-4" style={{
        color: unreadCount > 0 ? '#FF8C00' : 'rgba(255,255,255,0.5)'
      }} />
        {unreadCount > 0 && <motion.div initial={{
        scale: 0
      }} animate={{
        scale: 1
      }} className="absolute -top-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold" style={{
        background: '#FF8C00',
        color: '#000'
      }}>
            {unreadCount > 9 ? '9+' : unreadCount}
          </motion.div>}
      </motion.button>

      {/* Notification Panel */}
      <AnimatePresence>
        {open && <motion.div initial={{
        opacity: 0,
        scale: 0.95,
        y: -20
      }} animate={{
        opacity: 1,
        scale: 1,
        y: 0
      }} exit={{
        opacity: 0,
        scale: 0.95,
        y: -20
      }} className="absolute top-12 right-0 z-50 w-80 rounded-xl overflow-hidden shadow-2xl" style={{
        background: BG,
        border: `1px solid ${BORDER}`
      }}>
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3" style={{
          background: PANEL,
          borderBottom: `1px solid ${BORDER}`
        }}>
              <h3 className="text-sm font-bold uppercase" style={{
            color: G,
            fontFamily: 'Barlow Condensed, sans-serif'
          }}>
                Notifications {unreadCount > 0 && <span style={{
              color: '#FF8C00'
            }}>({unreadCount})</span>}
              </h3>
              <div className="flex items-center gap-1">
                {unreadCount > 0 && <button onClick={function () {
              return markAllMutation.mutate();
            }} disabled={markAllMutation.isPending} className="flex items-center gap-1 text-[11px] px-2 py-1 rounded-lg font-bold" style={{
              background: 'rgba(255,184,0,0.1)',
              color: G,
              border: '1px solid rgba(255,184,0,0.2)',
              fontFamily: 'Barlow Condensed, sans-serif'
            }} title="Mark all read">
                    <Check className="w-3 h-3" /> All
                  </button>}
                <button onClick={function () {
              return setOpen(false);
            }} aria-label="Close notifications" className="w-9 h-9 flex items-center justify-center rounded hover:bg-white/10">
                  <X className="w-4 h-4" style={{
                color: 'rgba(255,255,255,0.5)'
              }} />
                </button>
              </div>
            </div>

            {/* Category filter tabs */}
            <div className="flex border-b" style={{
          borderColor: BORDER,
          background: '#07070F'
        }}>
              {[['all', 'All'], ['tips', 'Tips'], ['subs', 'Subs'], ['live', 'Live'], ['system', 'System']].map(function ([id, label]) {
            return <button key={id} onClick={function () {
              setCategory(id);
              try {
                localStorage.setItem('notif_category', id);
              } catch {}
            }} className="flex-1 py-1.5 text-[11px] font-black uppercase transition-all" style={{
              fontFamily: 'Barlow Condensed, sans-serif',
              color: category === id ? G : 'rgba(255,255,255,0.3)',
              borderBottom: category === id ? `2px solid ${G}` : '2px solid transparent',
              background: category === id ? 'rgba(255,184,0,0.05)' : 'transparent'
            }}>
                  {label}
                </button>;
          })}
            </div>

            {/* Notifications List */}
            <div className="max-h-80 overflow-y-auto px-2 py-2 space-y-1.5">
              {filtered.length > 0 ? filtered.map(function (notif) {
            return <motion.div key={notif.id} layout initial={{
              opacity: 0,
              x: -20
            }} animate={{
              opacity: 1,
              x: 0
            }} exit={{
              opacity: 0,
              x: 20
            }} onClick={function () {
              return handleNotificationClick(notif);
            }} className="p-3 rounded-lg cursor-pointer transition-all hover:opacity-80" style={{
              background: PRIORITY_COLORS[notif.priority || 'normal'],
              border: `1px solid ${PRIORITY_BORDERS[notif.priority || 'normal']}`,
              opacity: notif.is_read ? 0.6 : 1
            }}>
                    <div className="flex gap-2.5 items-start">
                      <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5" style={{
                  background: `${G}15`
                }}>
                        {ICON_MAP[notif.type] || <Bell className="w-3.5 h-3.5" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-white">{notif.title}</p>
                        <p className="text-[10px] text-white/60 mt-0.5 leading-snug">{notif.message}</p>
                        <p className="text-[9px] mt-0.5" style={{
                    color: 'rgba(255,255,255,0.25)'
                  }}>{timeAgo(notif.created_date)}</p>
                        {notif.metadata && notif.metadata.amount && <p className="text-[10px] text-[#FFB800]/80 mt-1">
                            {notif.metadata.amount}
                          </p>}
                      </div>
                      <button onClick={function (e) {
                  e.stopPropagation();
                  deleteMutation.mutate(notif.id);
                }} aria-label="Delete notification" className="w-8 h-8 flex items-center justify-center rounded hover:bg-white/10 shrink-0">
                        <X className="w-3 h-3" style={{
                    color: 'rgba(255,255,255,0.4)'
                  }} />
                      </button>
                    </div>
                  </motion.div>;
          }) : <div className="py-6 text-center text-[10px]" style={{
            color: 'rgba(255,255,255,0.3)'
          }}>
                  {category === 'all' ? '🔔 No notifications yet' : `No ${category} notifications`}
                </div>}
            </div>
          </motion.div>}
      </AnimatePresence>
    </>;
}