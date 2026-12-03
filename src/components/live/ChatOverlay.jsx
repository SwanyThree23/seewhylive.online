import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Send, SmilePlus, X, Shield, Star, MessageSquare } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import RoomPresenceStrip from '@/components/live/RoomPresenceStrip';

const EMOJI_REACTIONS = ['👍', '❤️', '🔥', '😂', '🤔', '✨', '🎉', '💯'];
const MAX_CHARS = 200;

function highlightMentions(text) {
  const parts = text.split(/(@\w+)/g);
  return parts.map((part, i) =>
    part.startsWith('@')
      ? <span key={i} className="font-bold" style={{ color: '#FFB800' }}>{part}</span>
      : part
  );
}

function initialsOf(name) {
  if (!name) return '?';
  return name.trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
}

function timeOf(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function MessageTypeBadge({ msg }) {
  if (msg.is_super_chat || msg.transaction_type === 'super_chat') {
    return (
      <span className="text-[10px] px-1.5 py-0.5 rounded-full font-bold flex items-center gap-0.5"
        style={{ background: 'rgba(255,184,0,0.2)', color: '#FFB800', border: '1px solid rgba(255,184,0,0.3)' }}>
        <Star className="w-2.5 h-2.5" /> SUPER
      </span>
    );
  }
  if (msg.is_moderator) {
    return (
      <span className="text-[10px] px-1.5 py-0.5 rounded-full font-bold"
        style={{ background: 'rgba(255,184,0,0.3)', color: '#FFB800' }}>
        MOD
      </span>
    );
  }
  return null;
}

function ChatMessage({ msg, isOwn, grouped }) {
  const isSuperChat = msg.is_super_chat || msg.transaction_type === 'super_chat';
  const isSystem = msg.type === 'system';
  const hasMention = msg.content?.includes('@');

  if (isSystem) {
    return (
      <div className="flex justify-center px-2" style={{ marginTop: grouped ? 4 : 12 }}>
        <span className="text-[10px] px-2 py-1 rounded-full text-center"
          style={{ background: 'rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.45)' }}>
          {msg.content}
        </span>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      className={`flex gap-2 ${isOwn ? 'justify-end' : 'justify-start'}`}
      style={{ marginTop: grouped ? 2 : 12 }}
    >
      {!isOwn && (grouped
        ? <div style={{ width: 26, flexShrink: 0 }} />
        : <div className="flex-shrink-0 rounded-full flex items-center justify-center text-[9px] font-black"
            style={{
              width: 26, height: 26, marginTop: 2,
              background: isSuperChat ? 'rgba(255,184,0,0.22)' : msg.is_moderator ? 'rgba(255,184,0,0.16)' : 'rgba(255,255,255,0.1)',
              color: isSuperChat || msg.is_moderator ? '#FFB800' : 'rgba(255,255,255,0.65)',
            }}>
            {msg.is_moderator ? <Shield className="w-3 h-3" /> : initialsOf(msg.user_name)}
          </div>
      )}

      <div className={`flex flex-col min-w-0 ${isOwn ? 'items-end' : 'items-start'}`} style={{ maxWidth: '78%' }}>
        {!grouped && (
          <div className="flex items-center gap-1 mb-1 px-0.5">
            <span className="text-[11px] font-bold truncate"
              style={{ color: isOwn ? 'rgba(255,184,0,0.85)' : 'rgba(255,255,255,0.75)' }}>
              {isOwn ? 'You' : msg.user_name}
            </span>
            <MessageTypeBadge msg={msg} />
            <span className="text-[9px] font-mono" style={{ color: 'rgba(255,255,255,0.25)' }}>
              {timeOf(msg.created_date)}
            </span>
          </div>
        )}

        <div className="px-3 py-1.5 text-xs leading-relaxed break-words"
          style={{
            background: isOwn
              ? 'linear-gradient(135deg, rgba(255,184,0,0.92), rgba(255,140,0,0.88))'
              : isSuperChat
              ? 'linear-gradient(90deg, rgba(255,184,0,0.16), rgba(255,184,0,0.07))'
              : 'rgba(255,255,255,0.07)',
            color: isOwn ? '#1A1200' : 'rgba(255,255,255,0.88)',
            border: isSuperChat && !isOwn ? '1px solid rgba(255,184,0,0.35)' : '1px solid transparent',
            borderRadius: 14,
            borderBottomRightRadius: isOwn ? 4 : 14,
            borderBottomLeftRadius: isOwn ? 14 : 4,
            fontWeight: isOwn ? 600 : 400,
          }}>
          {isSuperChat && msg.amount > 0 && (
            <span className="text-[10px] font-black font-mono mr-1" style={{ color: '#00FF88' }}>
              ${Number(msg.amount).toFixed(2)}
            </span>
          )}
          {hasMention && !isOwn ? highlightMentions(msg.content) : msg.content}
        </div>
      </div>
    </motion.div>
  );
}

export default function ChatOverlay({ roomId, isVisible = true, onClose }) {
  const [open, setOpen]                 = useState(isVisible);
  const [messages, setMessages]         = useState([]);
  const [inputValue, setInputValue]     = useState('');
  const [showEmojis, setShowEmojis]     = useState(false);
  const [recentReactions, setRecentReactions] = useState({});
  const [charWarning, setCharWarning]   = useState(false);
  const messagesEndRef = useRef(null);

  const { data: user } = useQuery({
    queryKey: ['currentUser'],
    queryFn: () => base44.auth.me(),
  });

  // Load the room's history once, then follow it live — every message from
  // every device lands here the moment it is sent, no polling.
  useEffect(() => {
    if (!roomId) return;
    let cancelled = false;

    base44.entities.Message.filter({ room_id: roomId }, '-created_date', 50)
      .then((list) => { if (!cancelled) setMessages(list); })
      .catch(() => {});

    const unsub = base44.entities.Message.subscribe((event) => {
      const d = event?.data;
      if (!d || d.room_id !== roomId) return;
      setMessages((prev) => {
        const rest = prev.filter((m) => m.id !== d.id);
        return event.type === 'delete' ? rest : [d, ...rest].slice(0, 80);
      });
    });

    return () => { cancelled = true; if (unsub) unsub(); };
  }, [roomId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSendMessage = async () => {
    if (!inputValue.trim() || !user) return;
    const trimmed = inputValue.slice(0, MAX_CHARS);
    try {
      await base44.entities.Message.create({
        room_id: roomId,
        user_id: user.id,
        user_name: user.full_name,
        content: trimmed,
        is_moderator: user.role === 'admin' || user.role === 'moderator',
      });
      setInputValue('');
      setCharWarning(false);
    } catch (error) {
    }
  };

  const handleInputChange = (e) => {
    const val = e.target.value;
    if (val.length > MAX_CHARS) {
      setCharWarning(true);
      return;
    }
    setCharWarning(false);
    setInputValue(val);
  };

  const handleEmoji = (emoji) => {
    if (!user) return;
    const reactionKey = `${user.id}-${Date.now()}`;
    setRecentReactions(prev => ({ ...prev, [reactionKey]: emoji }));
    setTimeout(() => {
      setRecentReactions(prev => {
        const next = { ...prev };
        delete next[reactionKey];
        return next;
      });
    }, 3000);
    setShowEmojis(false);
  };

  const charsLeft = MAX_CHARS - inputValue.length;
  const ordered = [...messages].sort((a, b) => new Date(a.created_date) - new Date(b.created_date));

  useEffect(() => {
    setOpen(isVisible);
  }, [isVisible]);

  const handleClose = () => {
    setOpen(false);
    if (typeof onClose === 'function') onClose();
  };

  if (!isVisible) return null;

  // Closed by the viewer — keep a small pill so chat can be reopened
  if (!open) {
    return (
      <button onClick={() => setOpen(true)} aria-label="Open live chat"
        className="fixed right-3 z-40 flex items-center gap-2 rounded-full active:scale-95 transition-transform"
        style={{ bottom: 84, padding: '10px 14px', background: 'rgba(3,3,10,0.96)', border: '1px solid rgba(255,184,0,0.35)', color: '#FFB800', boxShadow: '0 6px 24px rgba(0,0,0,0.55)' }}>
        <MessageSquare className="w-4 h-4" />
        <span className="text-xs font-black" style={{ fontFamily: 'Barlow Condensed, sans-serif', letterSpacing: '0.06em' }}>Chat</span>
      </button>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="fixed bottom-20 right-3 left-3 sm:left-auto w-auto sm:w-80 h-[min(62vh,24rem)] rounded-2xl flex flex-col overflow-hidden z-40"
      style={{ background: 'rgba(3,3,10,0.95)', border: '1px solid rgba(255,184,0,0.2)' }}
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-bold text-white">Live Chat</h3>
          {messages.length > 0 && (
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full" style={{ background: 'rgba(255,184,0,0.15)', color: '#FFB800' }}>
              {messages.length}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <RoomPresenceStrip roomId={roomId} user={user} />
          <button onClick={handleClose} aria-label="Close live chat" className="text-white/40 hover:text-white/70 transition-colors p-1">
          <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto scrollbar-hide p-2.5">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center px-6">
            <div className="w-10 h-10 rounded-full flex items-center justify-center mb-2"
              style={{ background: 'rgba(255,184,0,0.12)' }}>
              <MessageSquare className="w-5 h-5" style={{ color: '#FFB800' }} />
            </div>
            <p className="text-xs font-bold text-white/70">Say hi to the room</p>
            <p className="text-[11px] mt-1" style={{ color: 'rgba(255,255,255,0.35)' }}>
              Nobody's talking yet — kick off the conversation.
            </p>
          </div>
        )}
        <AnimatePresence initial={false}>
          {ordered.map((msg, i) => {
            const prev = ordered[i - 1];
            const grouped = !!prev
              && prev.user_id === msg.user_id
              && msg.type !== 'system' && prev.type !== 'system'
              && (new Date(msg.created_date) - new Date(prev.created_date)) < 180000;
            return (
              <ChatMessage
                key={msg.id || i}
                msg={msg}
                grouped={grouped}
                isOwn={!!user && msg.user_id === user.id}
              />
            );
          })}
        </AnimatePresence>
        <div ref={messagesEndRef} />
      </div>

      {/* Floating reactions */}
      <div className="absolute inset-0 pointer-events-none">
        {Object.entries(recentReactions).map(([key, emoji]) => (
          <motion.div
            key={key}
            initial={{ y: 0, opacity: 1, x: 0 }}
            animate={{ y: -100, opacity: 0, x: Math.random() * 40 - 20 }}
            transition={{ duration: 2 }}
            className="absolute bottom-20 right-4 text-xl pointer-events-none"
          >
            {emoji}
          </motion.div>
        ))}
      </div>

      {/* Emoji picker */}
      <AnimatePresence>
        {showEmojis && (
          <motion.div
            initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
            className="border-t border-white/10 p-2 flex flex-wrap gap-1.5 bg-black/30"
          >
            {EMOJI_REACTIONS.map(emoji => (
              <motion.button key={emoji} whileHover={{ scale: 1.2 }} whileTap={{ scale: 0.9 }}
                onClick={() => handleEmoji(emoji)}
                className="text-lg p-1 rounded-lg transition-all hover:bg-white/10">
                {emoji}
              </motion.button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Input */}
      <div className="border-t border-white/10 p-3">
        <div className="flex gap-1.5 items-center">
          <div className="flex-1 relative">
            <input
              type="text"
              value={inputValue}
              onChange={handleInputChange}
              onKeyPress={(e) => e.key === 'Enter' && handleSendMessage()}
              placeholder="Message the room…"
              maxLength={MAX_CHARS}
              className="w-full bg-white/5 text-xs text-white placeholder:text-white/30 rounded-full px-3.5 py-2.5 border focus:outline-none transition-colors pr-8"
              style={{ borderColor: charWarning ? 'rgba(255,32,64,0.6)' : 'rgba(255,255,255,0.1)' }}
            />
            {/* Char counter — only show when near limit */}
            {inputValue.length > MAX_CHARS * 0.75 && (
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[9px] font-mono"
                style={{ color: charsLeft < 20 ? '#FF2040' : 'rgba(255,255,255,0.3)' }}>
                {charsLeft}
              </span>
            )}
          </div>
          <motion.button whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}
            onClick={() => setShowEmojis(!showEmojis)}
            aria-label="Add a reaction"
            className="w-9 h-9 flex items-center justify-center rounded-full transition-all"
            style={{ background: 'rgba(255,184,0,0.1)', border: '1px solid rgba(255,184,0,0.3)' }}>
            <SmilePlus className="w-4 h-4 text-[#FFB800]" />
          </motion.button>
          <motion.button whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}
            onClick={handleSendMessage}
            disabled={!inputValue.trim()}
            aria-label="Send message"
            className="w-9 h-9 flex items-center justify-center rounded-full transition-all disabled:opacity-40"
            style={{ background: 'rgba(255,184,0,0.2)', border: '1px solid rgba(255,184,0,0.4)' }}>
            <Send className="w-4 h-4 text-[#FFB800]" />
          </motion.button>
        </div>
      </div>
    </motion.div>
  );
}