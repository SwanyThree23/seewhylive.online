import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { ShoppingBag, Package, Plus, X, BarChart2, Truck, ShoppingCart } from 'lucide-react';
import ShopDashboard from '../components/merch/ShopDashboard';
import ShoppableReel from '../components/shoppable/ShoppableReel';
import ShoppableVideoAnalytics from '../components/shoppable/ShoppableVideoAnalytics';
import CartSheet from '../components/merch/CartSheet';
import { useMerchCart } from '../hooks/useMerchCart';
import { toast } from 'sonner';
import SwanyBotWidget from '../components/guide/ARIAWidget';
import NotificationBell from '../components/shared/NotificationBell';
import RewardShop from '../components/loyalty/RewardShop';
import StreamerMonetizationCenter from '../components/monetization/StreamerMonetizationCenter';
import SwanAIRecommendations from '../components/live/SwanAIRecommendations';
import NativeSelect from '../components/ui/NativeSelect';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';

var API_BASE = (import.meta.env.VITE_SERVER_URL || import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001') + '/api';
function getToken() {
  return localStorage.getItem('sw_token') || localStorage.getItem('auth_token') || '';
}

var BG      = '#080B18';
var GOLD    = '#D4AF37';
var CRIMSON = '#800020';
var GREEN   = '#6DBF7E';
var T       = { fontFamily: 'Barlow Condensed, sans-serif' };

var SIZES = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'];
var STATUS_COLOR = {
  pending:   { bg: 'rgba(212,175,55,0.12)',  border: 'rgba(212,175,55,0.3)',   color: GOLD    },
  confirmed: { bg: 'rgba(74,138,122,0.1)',     border: 'rgba(74,138,122,0.3)',    color: '#4A8A7A' },
  shipped:   { bg: 'rgba(123,93,166,0.1)',   border: 'rgba(123,93,166,0.3)', color: '#7B5DA6' },
  delivered: { bg: 'rgba(109,191,126,0.1)',   border: 'rgba(109,191,126,0.3)', color: GREEN   },
  cancelled: { bg: 'rgba(255,30,80,0.1)',     border: 'rgba(255,30,80,0.3)',    color: '#ff1e50' },
};

/* ── Fan: Product Sheet ───────────────────────────────────── */
function ProductSheet({ item, onClose, user }) {
  var [size, setSize]     = useState('');
  var [qty, setQty]       = useState(1);
  var [success, setSuccess] = useState(false);
  var queryClient         = useQueryClient();

  var totalUsd    = Math.floor(item.price_usd * qty * 100) / 100;
  var creatorGets = Math.floor(item.price_usd * qty * 90) / 100;

  var orderMutation = useMutation({
    mutationFn: function() {
      return fetch(API_BASE + '/ppv/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify({ streamId: item.id, priceCents: Math.floor(item.price_usd * qty * 100) }),
      }).then(function(r) { return r.ok ? r.json() : {}; });
    },
    onSuccess: function() { setSuccess(true); queryClient.invalidateQueries(['merch-items']); },
    onError: function() { toast.error('Order failed — please try again'); },
  });

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center"
      style={{ background: 'rgba(0,0,0,0.75)' }} onClick={onClose}>
      <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
        className="w-full max-w-lg rounded-t-2xl overflow-hidden"
        style={{ background: 'rgba(13,6,24,0.99)', border: '1px solid rgba(212,175,55,0.2)' }}
        onClick={function(e) { e.stopPropagation(); }}>

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor: 'rgba(255,255,255,0.07)' }}>
          <span className="font-black text-sm text-white" style={T}>{item.name}</span>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.4)', cursor: 'pointer' }}>
            <X className="w-5 h-5" />
          </button>
        </div>

        {success ? (
          <div className="p-10 text-center">
            <div className="text-5xl mb-3">✅</div>
            <p className="font-black text-xl mb-1" style={{ color: GOLD, fontFamily: 'Barlow Condensed, sans-serif' }}>Order Placed!</p>
            <p className="text-sm" style={{ color: 'rgba(255,255,255,0.4)' }}>Pending confirmation from creator</p>
            <button onClick={onClose} className="mt-5 px-6 py-2.5 rounded-xl font-black uppercase text-xs"
              style={{ background: CRIMSON, border: '1px solid ' + GOLD + '30', color: GOLD, cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif' }}>
              Close
            </button>
          </div>
        ) : (
          <div className="p-5 space-y-4">
            {/* Product image */}
            <div className="h-44 rounded-xl flex items-center justify-center overflow-hidden"
              style={{ background: item.image_url ? undefined : 'linear-gradient(135deg, ' + CRIMSON + '44, rgba(13,6,24,0.8))' }}>
              {item.image_url
                ? <img src={item.image_url} alt={item.name} className="w-full h-full object-cover" />
                : <span className="text-6xl">👕</span>}
            </div>

            {/* Title + Price */}
            <div className="flex items-start justify-between">
              <div>
                <p className="font-black text-lg text-white" style={T}>{item.name}</p>
                {item.description && <p className="text-[12px] mt-0.5" style={{ color: 'rgba(255,255,255,0.4)' }}>{item.description}</p>}
              </div>
              <p className="font-black text-2xl" style={{ color: GOLD, fontFamily: 'Orbitron, monospace' }}>${item.price_usd}</p>
            </div>

            {/* Sizes */}
            {(item.sizes_available && item.sizes_available.length) > 0 && (
              <div>
                <p className="text-[10px] font-black uppercase mb-2" style={{ color: 'rgba(255,255,255,0.35)', fontFamily: 'Barlow Condensed, sans-serif' }}>Size</p>
                <div className="flex gap-2 flex-wrap">
                  {item.sizes_available.map(function(s) {
                    return (
                      <button key={s} onClick={function() { setSize(s); }}
                        className="px-3 py-1.5 rounded-lg font-black text-xs transition-all"
                        style={{ background: size === s ? GOLD + '18' : 'rgba(255,255,255,0.04)', border: '1px solid ' + (size === s ? GOLD : 'rgba(255,255,255,0.1)'), color: size === s ? GOLD : 'rgba(255,255,255,0.5)', cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif' }}>
                        {s}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Quantity */}
            <div className="flex items-center gap-3">
              <p className="text-[10px] font-black uppercase" style={{ color: 'rgba(255,255,255,0.35)', fontFamily: 'Barlow Condensed, sans-serif' }}>Qty</p>
              <button onClick={function() { setQty(function(q) { return Math.max(1, q - 1); }); }}
                className="w-8 h-8 rounded-full flex items-center justify-center font-black text-lg"
                style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', cursor: 'pointer' }}>
                −
              </button>
              <span className="font-black text-xl w-6 text-center" style={{ color: '#fff', fontFamily: 'Orbitron, monospace' }}>{qty}</span>
              <button onClick={function() { setQty(function(q) { return q + 1; }); }}
                className="w-8 h-8 rounded-full flex items-center justify-center font-black text-lg"
                style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', cursor: 'pointer' }}>
                +
              </button>
            </div>

            {/* 90/10 split note */}
            <div className="p-3 rounded-xl flex items-center justify-between"
              style={{ background: GOLD + '08', border: '1px solid ' + GOLD + '20' }}>
              <span className="text-[11px]" style={{ color: 'rgba(255,255,255,0.4)', fontFamily: 'Barlow Condensed, sans-serif' }}>
                Creator keeps 90% · Total: <strong style={{ color: GOLD }}>${totalUsd}</strong>
              </span>
            </div>

            {/* Buy CTA */}
            <motion.button whileTap={{ scale: 0.96 }}
              onClick={function() { orderMutation.mutate(); }}
              disabled={orderMutation.isPending}
              className="w-full py-3.5 rounded-xl font-black uppercase text-sm"
              style={{ background: orderMutation.isPending ? 'rgba(128,0,32,0.4)' : 'linear-gradient(90deg, ' + CRIMSON + ', ' + GOLD + ')', border: 'none', color: orderMutation.isPending ? 'rgba(255,255,255,0.3)' : '#07050A', cursor: orderMutation.isPending ? 'default' : 'pointer', fontFamily: 'Barlow Condensed, sans-serif' }}>
              {orderMutation.isPending ? 'Placing Order…' : 'Buy Now — $' + totalUsd}
            </motion.button>
          </div>
        )}
      </motion.div>
    </div>
  );
}

/* ── Creator: Add Item Form ───────────────────────────────── */
function AddItemModal({ creatorId, onClose }) {
  var queryClient = useQueryClient();
  var [form, setForm] = useState({ name: '', price_usd: '', description: '', sizes_available: [] });
  var set = function(k, v) { setForm(function(f) { return { ...f, [k]: v }; }); };

  var toggleSize = function(s) {
    setForm(function(f) {
      return {
        ...f,
        sizes_available: f.sizes_available.includes(s)
          ? f.sizes_available.filter(function(x) { return x !== s; })
          : f.sizes_available.concat([s]),
      };
    });
  };

  var addMutation = useMutation({
    mutationFn: function() {
      return fetch(API_BASE + '/merch/items', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + getToken(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: form.name, price: parseFloat(form.price_usd) || 0, stock: 100, cat: 'accessories' }),
      }).then(function(r) { return r.ok ? r.json() : Promise.reject(new Error('Failed')); });
    },
    onSuccess: function() {
      queryClient.invalidateQueries(['merch-items', creatorId]);
      toast.success('Item added!');
      onClose();
    },
    onError: function() { toast.error('Failed to add item'); },
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.75)' }} onClick={onClose}>
      <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}
        className="w-full max-w-md rounded-2xl overflow-hidden"
        style={{ background: 'rgba(13,6,24,0.99)', border: '1px solid rgba(212,175,55,0.2)' }}
        onClick={function(e) { e.stopPropagation(); }}>

        <div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor: 'rgba(255,255,255,0.07)' }}>
          <div className="flex items-center gap-2">
            <Plus className="w-4 h-4" style={{ color: GOLD }} />
            <span className="font-black text-sm text-white" style={T}>Add Merch Item</span>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.4)', cursor: 'pointer' }}>
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {[
            { key: 'name',        label: 'Item Name',   ph: 'e.g. Vintage Hoodie',    max: 100 },
            { key: 'price_usd',   label: 'Price (USD)', ph: '29.99',                  max: 10 },
            { key: 'description', label: 'Description', ph: 'Optional description…',  max: 300 },
          ].map(function(item_) {
            var key = item_.key;
            var label = item_.label;
            var ph = item_.ph;
            var max = item_.max;
            return (
              <div key={key}>
                <p className="text-[10px] font-black uppercase mb-1.5" style={{ color: 'rgba(255,255,255,0.35)', fontFamily: 'Barlow Condensed, sans-serif' }}>{label}</p>
                <input value={form[key]} onChange={function(e) { set(key, e.target.value); }} placeholder={ph}
                  maxLength={max}
                  className="w-full px-3 py-2.5 rounded-xl text-sm outline-none"
                  style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', fontFamily: 'Barlow Condensed, sans-serif' }}
                />
              </div>
            );
          })}

          {/* Sizes */}
          <div>
            <p className="text-[10px] font-black uppercase mb-1.5" style={{ color: 'rgba(255,255,255,0.35)', fontFamily: 'Barlow Condensed, sans-serif' }}>Available Sizes</p>
            <div className="flex gap-2 flex-wrap">
              {SIZES.map(function(s) {
                return (
                  <button key={s} onClick={function() { toggleSize(s); }}
                    className="px-3 py-1 rounded-lg font-black text-xs transition-all"
                    style={{ background: form.sizes_available.includes(s) ? GOLD + '18' : 'rgba(255,255,255,0.04)', border: '1px solid ' + (form.sizes_available.includes(s) ? GOLD : 'rgba(255,255,255,0.1)'), color: form.sizes_available.includes(s) ? GOLD : 'rgba(255,255,255,0.4)', cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif' }}>
                    {s}
                  </button>
                );
              })}
            </div>
          </div>

          <motion.button whileTap={{ scale: 0.97 }}
            onClick={function() { if (form.name) { addMutation.mutate(); } }}
            disabled={!form.name || addMutation.isPending}
            className="w-full py-3 rounded-xl font-black uppercase text-xs mt-2"
            style={{ background: !form.name || addMutation.isPending ? 'rgba(128,0,32,0.3)' : 'linear-gradient(90deg, ' + CRIMSON + ', ' + GOLD + ')', border: 'none', color: !form.name || addMutation.isPending ? 'rgba(255,255,255,0.3)' : '#07050A', cursor: !form.name || addMutation.isPending ? 'default' : 'pointer', fontFamily: 'Barlow Condensed, sans-serif' }}>
            {addMutation.isPending ? 'Adding…' : 'Add to Store'}
          </motion.button>
        </div>
      </motion.div>
    </div>
  );
}

/* ── Main Page ────────────────────────────────────────────── */
export default function MerchStorePage() {
  var urlParams     = new URLSearchParams(window.location.search);
  var creatorParam  = urlParams.get('id');
  var [activeTab, setActiveTab] = useState('store');
  var [selected, setSelected]   = useState(null);
  var [showAdd, setShowAdd]     = useState(false);
  var [showCart, setShowCart]   = useState(false);
  var cart = useMerchCart();

  function addToCart(item) {
    cart.add(item);
    toast.success(item.name + ' added to cart');
  }

  var { data: user } = useQuery({
    queryKey: ['currentUser'],
    queryFn: function() { return fetch(API_BASE + '/users/me', { headers: { 'Authorization': 'Bearer ' + getToken() } }).then(function(r) { return r.ok ? r.json() : null; }); },
  });

  var targetCreatorId = creatorParam || (user && user.id);
  var isOwnStore      = !creatorParam || creatorParam === (user && user.id);

  var { data: items = [], isLoading } = useQuery({
    queryKey: ['merch-items', targetCreatorId],
    queryFn: function() {
      return fetch(API_BASE + '/merch/items?creatorId=' + encodeURIComponent(targetCreatorId), { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : []; })
        .then(function(d) { return Array.isArray(d) ? d : (d && d.items ? d.items : []); });
    },
    enabled: !!targetCreatorId,
  });

  var { data: allItems = [] } = useQuery({
    queryKey: ['merch-all-items', targetCreatorId],
    queryFn: function() {
      return fetch(API_BASE + '/merch/items?creatorId=' + encodeURIComponent(targetCreatorId), { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : []; })
        .then(function(d) { return Array.isArray(d) ? d : (d && d.items ? d.items : []); });
    },
    enabled: !!targetCreatorId && isOwnStore,
  });

  var { data: orders = [] } = useQuery({
    queryKey: ['merch-orders', targetCreatorId],
    queryFn: function() {
      return fetch(API_BASE + '/merch/orders?creator_id=' + encodeURIComponent(targetCreatorId), { headers: { 'Authorization': 'Bearer ' + getToken() } })
        .then(function(r) { return r.ok ? r.json() : []; });
    },
    enabled: !!targetCreatorId && isOwnStore,
  });

  var queryClient = useQueryClient();

  var toggleItemMutation = useMutation({
    mutationFn: function(args) {
      return fetch(API_BASE + '/merch/items/' + encodeURIComponent(args.id) + '/active', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify({ active: args.active }),
      }).then(function(r) { return r.ok ? r.json() : {}; });
    },
    onSuccess: function() { queryClient.invalidateQueries(['merch-all-items', targetCreatorId]); },
  });

  var updateOrderMutation = useMutation({
    mutationFn: function(args) {
      return fetch(API_BASE + '/merch/items/' + encodeURIComponent(args.id) + '/stock', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + getToken() },
        body: JSON.stringify({ delta: args.delta || -1 }),
      }).then(function(r) { return r.ok ? r.json() : {}; });
    },
    onSuccess: function() { queryClient.invalidateQueries(['merch-orders', targetCreatorId]); },
  });

  var totalRevenue = orders.filter(function(o) { return o.status !== 'cancelled' && o.status !== 'refunded'; })
    .reduce(function(s, o) { return s + (o.creator_payout || 0); }, 0);
  var totalSold    = allItems.reduce(function(s, i) { return s + (i.times_sold || 0); }, 0);

  var TABS = isOwnStore
    ? [
        { id: 'store',     label: 'Public Store', icon: ShoppingBag },
        { id: 'manage',    label: 'Manage Items', icon: Package },
        { id: 'orders',    label: 'Orders (' + orders.length + ')', icon: Truck },
        { id: 'dashboard', label: 'Dashboard',    icon: BarChart2 },
      ]
    : [{ id: 'store', label: 'Store', icon: ShoppingBag }];

  return (
    <div className="min-h-screen pb-12" style={{ background: BG }}>

      {/* ── Header ───────────────────────────────────────── */}
      <div className="sticky top-0 z-20 px-4 py-4 md:px-8 flex items-center justify-between border-b"
        style={{ borderColor: 'rgba(212,175,55,0.12)', background: 'rgba(8,11,24,0.97)', backdropFilter: 'blur(12px)' }}>
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center"
            style={{ background: 'linear-gradient(135deg, ' + CRIMSON + ', ' + GOLD + ')' }}>
            <ShoppingBag className="w-4 h-4 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-black text-white leading-none" style={T}>
              {isOwnStore ? 'My Merch Store' : 'Merch Store'}
            </h1>
            <p className="text-[11px] mt-0.5" style={{ color: 'rgba(255,255,255,0.4)' }}>
              {isOwnStore ? 'Manage your merchandise & orders' : items.length + ' items available'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={function() { setShowCart(true); }} aria-label="Open cart"
            className="relative flex items-center justify-center rounded-xl"
            style={{ width: 40, height: 40, background: 'rgba(212,175,55,0.1)', border: '1px solid rgba(212,175,55,0.3)', color: GOLD, cursor: 'pointer' }}>
            <ShoppingCart className="w-4 h-4" />
            {cart.count > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-black flex items-center justify-center"
                style={{ background: GOLD, color: '#07050A' }}>{cart.count}</span>
            )}
          </button>
          {isOwnStore && (
            <button onClick={function() { setShowAdd(true); }}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl font-black uppercase text-xs"
              style={{ background: 'linear-gradient(90deg, ' + CRIMSON + ', ' + GOLD + ')', border: 'none', color: '#07050A', cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif' }}>
              <Plus className="w-3.5 h-3.5" /> Add Item
            </button>
          )}
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 md:px-6 pt-5">

        {/* Creator stats (own store only) */}
        {isOwnStore && (
          <div className="grid grid-cols-3 gap-3 mb-5">
            {[
              { label: 'Items',    value: allItems.length,               color: '#4A8A7A' },
              { label: 'Sold',     value: totalSold,                     color: GOLD      },
              { label: 'Revenue',  value: '$' + totalRevenue.toFixed(0), color: GREEN     },
            ].map(function(stat) {
              return (
                <div key={stat.label} className="rounded-2xl p-4 text-center"
                  style={{ background: 'rgba(13,6,24,0.9)', border: '1px solid rgba(212,175,55,0.08)' }}>
                  <p className="text-2xl font-black" style={{ color: stat.color, fontFamily: 'Orbitron, monospace' }}>{stat.value}</p>
                  <p className="text-[10px] font-black uppercase mt-1" style={{ color: 'rgba(255,255,255,0.3)', fontFamily: 'Barlow Condensed, sans-serif' }}>{stat.label}</p>
                </div>
              );
            })}
          </div>
        )}

        {/* Tabs */}
        {TABS.length > 1 && (
          <div className="flex border-b mb-5" style={{ borderColor: 'rgba(255,255,255,0.07)' }}>
            {TABS.map(function(tab) {
              return (
                <button key={tab.id} onClick={function() { setActiveTab(tab.id); }}
                  className="flex items-center gap-1.5 px-4 py-2.5 font-black uppercase text-[10px] border-b-2 transition-all"
                  style={{ fontFamily: 'Barlow Condensed, sans-serif', color: activeTab === tab.id ? GOLD : 'rgba(255,255,255,0.35)', borderBottomColor: activeTab === tab.id ? GOLD : 'transparent', background: 'transparent', cursor: 'pointer' }}>
                  <tab.icon className="w-3 h-3" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}

        {/* ── STORE TAB ─────────────────────────────────── */}
        {activeTab === 'store' && (
          <>
            {!isLoading && items.length > 0 && (
              <ShoppableReel
                items={items}
                isOwner={isOwnStore}
                onAddToCart={addToCart}
                onOpenProduct={function(item) { setSelected(item); }}
              />
            )}
            {isLoading ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                {[...Array(8)].map(function(_, i) {
                  return (
                    <div key={i} className="rounded-2xl animate-pulse h-56" style={{ background: 'rgba(255,255,255,0.04)' }} />
                  );
                })}
              </div>
            ) : items.length === 0 ? (
              <div className="flex flex-col items-center py-24">
                <ShoppingBag className="w-14 h-14 mb-3" style={{ color: 'rgba(255,255,255,0.08)' }} />
                <p className="font-black text-sm uppercase" style={{ color: 'rgba(255,255,255,0.2)', fontFamily: 'Barlow Condensed, sans-serif' }}>No items yet</p>
                {isOwnStore && (
                  <button onClick={function() { setShowAdd(true); }}
                    className="mt-4 px-5 py-2 rounded-xl font-black uppercase text-xs"
                    style={{ background: 'rgba(212,175,55,0.1)', border: '1px solid rgba(212,175,55,0.3)', color: GOLD, cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif' }}>
                    + Add Your First Item
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                {items.map(function(item, i) {
                  return (
                    <motion.div key={item.id}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.04 }}
                      whileHover={{ y: -4, scale: 1.02 }}
                      onClick={function() { setSelected(item); }}
                      className="rounded-2xl overflow-hidden cursor-pointer"
                      style={{ background: 'rgba(13,6,24,0.9)', border: '1px solid rgba(212,175,55,0.1)' }}>

                      {/* Image */}
                      <div className="h-40 flex items-center justify-center overflow-hidden relative"
                        style={{ background: item.image_url ? undefined : 'linear-gradient(135deg, ' + CRIMSON + '44, rgba(13,6,24,0.8))' }}>
                        {item.image_url
                          ? <img src={item.image_url} alt={item.name} className="w-full h-full object-cover" />
                          : <span className="text-5xl">👕</span>}
                        {item.is_live_exclusive && (
                          <div className="absolute top-2 left-2 px-1.5 py-0.5 rounded text-[9px] font-black uppercase"
                            style={{ background: CRIMSON, color: GOLD, fontFamily: 'Barlow Condensed, sans-serif' }}>Live Only</div>
                        )}
                        {item.stock != null && item.stock < 10 && item.stock > 0 && (
                          <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded text-[9px] font-black uppercase"
                            style={{ background: '#FF9500', color: '#000', fontFamily: 'Barlow Condensed, sans-serif' }}>Low Stock</div>
                        )}
                      </div>

                      {/* Info */}
                      <div className="p-3">
                        <p className="font-black text-sm text-white truncate" style={T}>{item.name}</p>
                        {item.description && <p className="text-[10px] mt-0.5 line-clamp-1" style={{ color: 'rgba(255,255,255,0.35)' }}>{item.description}</p>}
                        <div className="flex items-center justify-between mt-2">
                          <span className="font-black text-base" style={{ color: GOLD, fontFamily: 'Orbitron, monospace' }}>${item.price_usd}</span>
                          <span className="text-[10px] font-black px-1.5 py-0.5 rounded"
                            style={{ background: 'rgba(212,175,55,0.08)', color: 'rgba(255,255,255,0.35)', fontFamily: 'Barlow Condensed, sans-serif' }}>
                            {item.times_sold || 0} sold
                          </span>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* ── MANAGE TAB ────────────────────────────────── */}
        {activeTab === 'manage' && isOwnStore && (
          <div className="space-y-3">
            {allItems.length === 0 ? (
              <div className="text-center py-12">
                <Package className="w-12 h-12 mx-auto mb-2" style={{ color: 'rgba(255,255,255,0.1)' }} />
                <p className="font-black text-sm uppercase" style={{ color: 'rgba(255,255,255,0.2)', fontFamily: 'Barlow Condensed, sans-serif' }}>No items yet</p>
              </div>
            ) : allItems.map(function(item) {
              return (
                <div key={item.id} className="flex items-center gap-3 p-3 rounded-xl"
                  style={{ background: 'rgba(13,6,24,0.9)', border: '1px solid rgba(255,255,255,0.06)' }}>
                  <div className="w-12 h-12 rounded-lg flex items-center justify-center text-2xl overflow-hidden shrink-0"
                    style={{ background: item.image_url ? undefined : CRIMSON + '20', border: '1px solid rgba(255,255,255,0.08)' }}>
                    {item.image_url ? <img src={item.image_url} className="w-full h-full object-cover" alt={item.name} /> : '👕'}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-black text-sm text-white truncate" style={T}>{item.name}</p>
                    <p className="text-[11px]" style={{ color: GOLD, fontFamily: 'Orbitron, monospace' }}>${item.price_usd}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px]" style={{ color: 'rgba(255,255,255,0.3)', fontFamily: 'Barlow Condensed, sans-serif' }}>{item.times_sold || 0} sold</span>
                    <button onClick={function() { toggleItemMutation.mutate({ id: item.id, field: 'is_live_exclusive', val: !item.is_live_exclusive }); }}
                      className="px-2 py-1 rounded text-[9px] font-black uppercase transition-all"
                      style={{ background: item.is_live_exclusive ? GOLD + '15' : 'rgba(255,255,255,0.04)', border: '1px solid ' + (item.is_live_exclusive ? GOLD : 'rgba(255,255,255,0.1)'), color: item.is_live_exclusive ? GOLD : 'rgba(255,255,255,0.35)', cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif' }}>
                      Live
                    </button>
                    <button onClick={function() { toggleItemMutation.mutate({ id: item.id, field: 'is_active', val: !item.is_active }); }}
                      className="px-2 py-1 rounded text-[9px] font-black uppercase transition-all"
                      style={{ background: item.is_active ? GREEN + '15' : 'rgba(255,255,255,0.04)', border: '1px solid ' + (item.is_active ? GREEN : 'rgba(255,255,255,0.1)'), color: item.is_active ? GREEN : 'rgba(255,255,255,0.35)', cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif' }}>
                      {item.is_active ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ── ORDERS TAB ────────────────────────────────── */}
        {activeTab === 'orders' && isOwnStore && (
          <div className="space-y-3">
            {orders.length === 0 ? (
              <div className="text-center py-12">
                <Truck className="w-12 h-12 mx-auto mb-2" style={{ color: 'rgba(255,255,255,0.1)' }} />
                <p className="font-black text-sm uppercase" style={{ color: 'rgba(255,255,255,0.2)', fontFamily: 'Barlow Condensed, sans-serif' }}>No orders yet</p>
              </div>
            ) : orders.map(function(order) {
              var sc = STATUS_COLOR[order.status] || STATUS_COLOR.pending;
              return (
                <div key={order.id} className="p-4 rounded-xl"
                  style={{ background: 'rgba(13,6,24,0.9)', border: '1px solid rgba(255,255,255,0.06)' }}>
                  <div className="flex items-start justify-between mb-2">
                    <div>
                      <p className="font-black text-sm text-white" style={T}>{order.item_name}</p>
                      <p className="text-[11px]" style={{ color: 'rgba(255,255,255,0.4)', fontFamily: 'Barlow Condensed, sans-serif' }}>
                        {order.buyer_name} {order.size ? '· ' + order.size : ''} · Qty {order.quantity || 1}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-black text-base" style={{ color: GOLD, fontFamily: 'Orbitron, monospace' }}>${order.total_usd && order.total_usd.toFixed(2)}</p>
                      <p className="text-[10px]" style={{ color: GREEN, fontFamily: 'Barlow Condensed, sans-serif' }}>+${order.creator_payout && order.creator_payout.toFixed(2)} yours</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase"
                      style={{ background: sc.bg, border: '1px solid ' + sc.border, color: sc.color, fontFamily: 'Barlow Condensed, sans-serif' }}>
                      {order.status}
                    </span>
                    {order.ordered_during_stream && (
                      <span className="px-2 py-0.5 rounded text-[9px] font-black uppercase"
                        style={{ background: CRIMSON, color: GOLD, fontFamily: 'Barlow Condensed, sans-serif' }}>Live Order</span>
                    )}
                    <NativeSelect value={order.status}
                      onChange={function(val) { updateOrderMutation.mutate({ id: order.id, status: val }); }}
                      className="ml-auto text-[11px] rounded-lg px-2 py-1 outline-none"
                      style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', fontFamily: 'Barlow Condensed, sans-serif', cursor: 'pointer' }}
                      options={['pending','confirmed','shipped','delivered','cancelled'].map(function(s) { return {value: s, label: s.charAt(0).toUpperCase() + s.slice(1)}; })} />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ── DASHBOARD TAB ─────────────────────────────── */}
        {activeTab === 'dashboard' && isOwnStore && targetCreatorId && (
          <>
            <ShopDashboard creatorId={targetCreatorId} />
            <ShoppableVideoAnalytics items={allItems} orders={orders} />
          </>
        )}

      </div>

      {/* Product Sheet */}
      <AnimatePresence>
        {selected && (
          <ProductSheet item={selected} user={user} onClose={function() { setSelected(null); }} />
        )}
      </AnimatePresence>

      {/* Add Item Modal */}
      <AnimatePresence>
        {showAdd && isOwnStore && (
          <AddItemModal creatorId={targetCreatorId} onClose={function() { setShowAdd(false); }} />
        )}
      </AnimatePresence>
      <CartSheet open={showCart} onClose={function() { setShowCart(false); }} cart={cart} user={user || null} />
      <SwanyBotWidget />
      <NotificationBell />
      <RewardShop creatorId={(user && user.id) || null} roomId={null} currentUser={user || null} />
      <StreamerMonetizationCenter />
      {/* Creator Studios */}
      <div style={{ margin: '0 0 16px', padding: 16, borderRadius: 16, border: '1px solid rgba(123,45,139,0.22)', background: 'rgba(13,6,24,0.5)' }}>
        <p style={{ fontSize: 11, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(176,102,204,0.7)', marginBottom: 12 }}>Creator Studios</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 10 }}>
          {[
            { emoji: '🎬', label: 'Micro Drama', sub: 'Episode creator', href: 'EpisodeCreatorStudio', color: '#7B2D8B' },
            { emoji: '🎵', label: 'AI Music', sub: 'Beat & vocal studio', href: 'AIMusic', color: '#00A8E8' },
            { emoji: '🎙️', label: 'Podcast Studio', sub: 'AI-assisted pods', href: 'PodcastStudio', color: '#B066CC' },
          ].map(function(s) {
            return (
              <Link key={s.href} to={createPageUrl(s.href)} style={{ textDecoration: 'none' }}>
                <div style={{ borderRadius: 12, padding: '10px 12px', border: '1px solid rgba(123,45,139,0.18)', background: 'rgba(255,255,255,0.03)', cursor: 'pointer' }}>
                  <div style={{ fontSize: 20, marginBottom: 4 }}>{s.emoji}</div>
                  <div style={{ fontSize: 11, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', color: s.color, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{s.label}</div>
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', fontFamily: 'Barlow Condensed, sans-serif', marginTop: 2 }}>{s.sub}</div>
                </div>
              </Link>
            );
          })}
        </div>
        <Link to={createPageUrl('EpisodeCreatorStudio')} style={{ textDecoration: 'none' }}>
          <div style={{ borderRadius: 12, padding: '8px 12px', textAlign: 'center', fontSize: 11, fontWeight: 900, fontFamily: 'Barlow Condensed, sans-serif', textTransform: 'uppercase', letterSpacing: '0.08em', background: 'rgba(123,45,139,0.1)', border: '1px solid rgba(123,45,139,0.3)', color: '#B066CC', cursor: 'pointer' }}>
            🎬 Launch Episode Creator Studio →
          </div>
        </Link>
      </div>
      <SwanAIRecommendations roomId={null} currentLayout='merch' viewerCount={0} />
    </div>
  );
}