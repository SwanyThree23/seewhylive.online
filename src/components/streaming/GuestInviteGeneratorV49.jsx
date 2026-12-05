import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { useMutation } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Link, Copy, Check, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

var ROLES = [
  { id: 'guest', label: 'Guest', description: 'Can speak and show video' },
  { id: 'cohost', label: 'Co-Host', description: 'Full host-level access' },
  { id: 'viewer', label: 'Viewer', description: 'Watch only' },
];

function generateToken() {
  var bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, function(b) { return b.toString(16).padStart(2, '0'); }).join('');
}

export default function GuestInviteGeneratorV49({ roomId }) {
  var [role, setRole] = useState('guest');
  var [guestName, setGuestName] = useState('');
  var [inviteUrl, setInviteUrl] = useState('');
  var [copied, setCopied] = useState(false);

  var inviteMutation = useMutation({
    mutationFn: async function() {
      var token = generateToken();
      await base44.entities.Activity.create({
        type: 'guest_invite',
        title: 'Guest invite for ' + roomId,
        description: JSON.stringify({ token, role, guestName, roomId }),
        user_id: null,
      });
      return token;
    },
    onSuccess: function(token) {
      var url = window.location.origin + '/GuestJoin?room=' + roomId + '&token=' + token + '&role=' + role;
      setInviteUrl(url);
      toast.success('Invite link created!');
    },
    onError: function() {
      toast.error('Failed to create invite');
    },
  });

  var handleCopy = function() {
    navigator.clipboard.writeText(inviteUrl).then(function() {
      setCopied(true);
      toast.success('Invite link copied!');
      setTimeout(function() { setCopied(false); }, 2000);
    }).catch(function() { toast.error('Copy failed.'); });
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="bg-[#0F1428]/50 border border-[#ffb800]/15 rounded-lg p-3 space-y-3"
    >
      <div className="flex items-center gap-2">
        <Link className="w-4 h-4 text-[#ffb800]" />
        <h3 className="text-sm font-bold text-white">Guest Invite</h3>
      </div>

      <div>
        <label className="text-[10px] text-white/60 uppercase block mb-1 font-semibold">Guest Name (Optional)</label>
        <input
          value={guestName}
          onChange={function(e) { setGuestName(e.target.value); }}
          placeholder="e.g., John Smith"
          className="w-full bg-white/5 border border-white/10 rounded px-2 py-1.5 text-[11px] text-white placeholder-white/40 outline-none"
        />
      </div>

      <div>
        <label className="text-[10px] text-white/60 uppercase block mb-2 font-semibold">Guest Role</label>
        <div className="space-y-1.5">
          {ROLES.map(function(r) {
            return (
              <button
                key={r.id}
                onClick={function() { setRole(r.id); }}
                className={'w-full text-left p-2 rounded border transition-all ' + (
                  role === r.id
                    ? 'bg-[#ffb800]/15 border-[#ffb800]/40'
                    : 'bg-white/3 border-white/8 hover:border-white/20'
                )}
              >
                <div className="flex items-center gap-2">
                  <div className={'w-3 h-3 rounded-full border-2 flex items-center justify-center ' + (role === r.id ? 'border-[#ffb800]' : 'border-white/30')}>
                    {role === r.id && <div className="w-1.5 h-1.5 rounded-full bg-[#ffb800]" />}
                  </div>
                  <div>
                    <p className="text-[11px] font-bold text-white">{r.label}</p>
                    <p className="text-[11px] text-white/40">{r.description}</p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <button
        onClick={function() { inviteMutation.mutate(); }}
        disabled={inviteMutation.isPending}
        style={{ width: '100%', background: '#FFB800', color: '#000', border: 'none', borderRadius: 8, fontWeight: 700, height: 36, cursor: inviteMutation.isPending ? 'not-allowed' : 'pointer', opacity: inviteMutation.isPending ? 0.6 : 1, fontFamily: 'Barlow Condensed, sans-serif', fontSize: 13 }}
      >
        {inviteMutation.isPending ? (
          <><Loader2 className="w-3 h-3 animate-spin inline mr-2" />Generating...</>
        ) : (
          'Generate Invite Link'
        )}
      </button>

      {inviteUrl && (
        <div className="bg-white/5 border border-white/10 rounded p-2.5 space-y-2">
          <p className="text-[11px] text-white/80 font-mono break-all">{inviteUrl}</p>
          <button
            onClick={handleCopy}
            className="w-full flex items-center justify-center gap-2 text-[11px] font-semibold rounded py-1.5"
            style={{ background: copied ? 'rgba(0,255,136,0.15)' : 'rgba(255,184,0,0.15)', color: copied ? '#00FF88' : '#FFB800', border: 'none', cursor: 'pointer' }}
          >
            {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            {copied ? 'Copied!' : 'Copy Invite Link'}
          </button>
        </div>
      )}
    </motion.div>
  );
}
