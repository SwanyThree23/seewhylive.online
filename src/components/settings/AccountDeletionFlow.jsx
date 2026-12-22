import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Drawer } from 'vaul';
import { toast } from 'sonner';
import { Trash2, X } from 'lucide-react';
import { API_BASE, getToken, ensureMediaToken } from '@/lib/ingestApi';

var T = { fontFamily: 'Barlow Condensed, sans-serif' };
var DANGER = '#EF4444';

var REASONS = [
  'I no longer use this service',
  'Privacy concerns',
  'Found a better platform',
  'Too many notifications',
  'Other reason',
];

var OUTCOMES = [
  'Your profile, stream keys, payment handles and personal details are permanently removed right away.',
  'Your streams, replays (VODs) and history are permanently removed.',
  'You are signed out on this device and lose access. This cannot be undone.',
];

// Deletes the account on the media server (DELETE /api/users/me), the same
// endpoint the main site uses. 404 means there is no server-side account to
// remove, which is fine. Returns an error message, or '' on success.
async function deleteOnServer() {
  var token = getToken() || await ensureMediaToken();
  if (!token) return '';
  try {
    var r = await fetch(API_BASE + '/users/me', { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } });
    if (r.status === 401) {
      // Stale media token: get a fresh one once and retry.
      try { localStorage.removeItem('sw_media_token'); } catch (e) { void e; }
      var fresh = await ensureMediaToken();
      if (!fresh) return 'Please sign in again, then delete your account.';
      r = await fetch(API_BASE + '/users/me', { method: 'DELETE', headers: { Authorization: 'Bearer ' + fresh } });
      if (r.status === 401) return 'Please sign in again, then delete your account.';
    }
    if (r.ok || r.status === 404) return '';
    var body = await r.json().catch(function() { return {}; });
    return (body && body.error) || 'Could not delete your account right now.';
  } catch (e) {
    return 'Could not reach the server. Check your connection and try again.';
  }
}

function clearLocal() {
  try { localStorage.clear(); } catch (e) { void e; }
  try { sessionStorage.clear(); } catch (e) { void e; }
}

/**
 * Account deletion flow — trigger button plus a two-step confirmation sheet.
 * Used from the Profile settings tab and the Settings page.
 */
export default function AccountDeletionFlow({ user }) {
  var [open, setOpen] = useState(false);
  var [step, setStep] = useState(1);
  var [reason, setReason] = useState('');
  var [confirmText, setConfirmText] = useState('');
  var [isDeleting, setIsDeleting] = useState(false);

  function close() {
    setOpen(false);
    setStep(1);
    setReason('');
    setConfirmText('');
  }

  async function handleDelete() {
    if (confirmText !== 'DELETE' || !(user && user.id)) return;
    setIsDeleting(true);
    var serverErr = await deleteOnServer();
    if (serverErr) {
      toast.error(serverErr);
      setIsDeleting(false);
      return;
    }
    try {
      await base44.entities.DeletionRequest.create({
        user_id: user.id,
        user_email: user.email,
        user_name: user.full_name,
        reason,
        status: 'pending',
        requested_at: new Date().toISOString(),
      });
      // The request is recorded, so a failure to clear the profile fields
      // must not block the user from leaving.
      try {
        await base44.auth.updateMe({ bio: '', avatar_url: '' });
      } catch {
        /* profile fields left as-is; the deletion request still stands */
      }
      toast.success('Account deleted. Signing you out…');
    } catch {
      // The server-side account is already gone; the platform record is a
      // follow-up and must not keep the person signed in.
      toast.success('Account deleted. Signing you out…');
    }
    clearLocal();
    try { await base44.auth.logout('/'); } catch (e) { window.location.replace('/'); }
  }

  return (
    <>
      <button
        onClick={function() { setOpen(true); }}
        className="w-full px-4 py-2.5 rounded-xl font-black uppercase text-[11px] text-left flex items-center gap-2"
        style={{
          background: 'rgba(255,32,64,0.04)',
          border: '1px solid rgba(255,32,64,0.12)',
          color: 'rgba(255,32,64,0.6)',
          userSelect: 'none',
          ...T,
        }}>
        <Trash2 className="w-3.5 h-3.5" />
        Delete My Account
      </button>

      <Drawer.Root open={open} onOpenChange={function(o) { if (!o) close(); }}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-[200]" style={{ background: 'rgba(0,0,0,0.75)' }} />
          <Drawer.Content
            className="fixed bottom-0 left-0 right-0 z-[210] rounded-t-2xl"
            style={{ background: 'rgba(3,3,10,0.99)', border: '1px solid rgba(255,32,64,0.3)', paddingBottom: 40 }}>
            <Drawer.Handle className="mx-auto mt-3 mb-5 w-10 h-1 rounded-full bg-white/15" />

            <div className="relative px-5 text-center pb-3" style={{ borderBottom: '1px solid rgba(255,32,64,0.1)' }}>
              <button
                onClick={close}
                aria-label="Close"
                className="absolute top-0 right-3 flex items-center justify-center rounded-xl"
                style={{ width: 44, height: 44, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.5)', userSelect: 'none' }}>
                <X className="w-4 h-4" />
              </button>
              <div className="w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-3"
                style={{ background: 'rgba(255,32,64,0.12)', border: '1px solid rgba(255,32,64,0.25)' }}>
                <Trash2 className="w-5 h-5" style={{ color: DANGER }} />
              </div>
              <p className="font-black text-lg text-white" style={T}>Delete Account?</p>
              <p className="text-xs mt-1" style={{ color: 'rgba(255,255,255,0.4)', ...T }}>
                Removing your account is permanent and cannot be undone.
              </p>
              <div className="flex items-center justify-center gap-2 mt-3">
                {[1, 2].map(function(s) { return (
                  <div key={s} className="rounded-full transition-all"
                    style={{ width: step >= s ? 20 : 8, height: 8, background: step >= s ? DANGER : 'rgba(255,32,64,0.2)' }} />
                ); })}
              </div>
            </div>

            {step === 1 && (
              <div className="p-5 space-y-3">
                <div className="rounded-xl p-3 space-y-1.5"
                  style={{ background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.15)' }}>
                  <p className="text-[10px] font-black uppercase" style={{ color: 'rgba(239,68,68,0.7)', ...T }}>
                    What happens next
                  </p>
                  {OUTCOMES.map(function(line) { return (
                    <p key={line} className="text-xs flex gap-2" style={{ color: 'rgba(255,255,255,0.55)', ...T }}>
                      <span style={{ color: DANGER }}>•</span>
                      <span>{line}</span>
                    </p>
                  ); })}
                  <p className="text-[10px] pt-1" style={{ color: 'rgba(255,255,255,0.35)', ...T }}>
                    Want a copy first? Download your data before continuing.
                  </p>
                </div>

                <p className="text-[10px] font-black uppercase text-center" style={{ color: 'rgba(239,68,68,0.7)', ...T }}>
                  Why are you leaving? (required)
                </p>
                <div className="space-y-2">
                  {REASONS.map(function(r) { return (
                    <button key={r} onClick={function() { setReason(r); }}
                      className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-bold transition-all"
                      style={{
                        background: reason === r ? 'rgba(239,68,68,0.15)' : 'rgba(255,255,255,0.04)',
                        border: `1px solid ${reason === r ? DANGER : 'rgba(255,255,255,0.08)'}`,
                        color: reason === r ? DANGER : 'rgba(255,255,255,0.55)',
                        userSelect: 'none',
                        ...T,
                      }}>
                      {reason === r ? '● ' : '○ '}{r}
                    </button>
                  ); })}
                </div>

                <button onClick={function() { setStep(2); }} disabled={!reason}
                  className="w-full py-3 rounded-xl font-black uppercase text-sm transition-all"
                  style={{
                    background: reason ? 'rgba(239,68,68,0.2)' : 'rgba(239,68,68,0.06)',
                    color: reason ? DANGER : 'rgba(239,68,68,0.3)',
                    userSelect: 'none',
                    ...T,
                  }}>
                  Continue →
                </button>
              </div>
            )}

            {step === 2 && (
              <div className="p-5 space-y-3">
                <div className="px-3 py-2 rounded-xl"
                  style={{ background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.15)' }}>
                  <p className="text-[10px] font-bold" style={{ color: 'rgba(255,255,255,0.35)', ...T }}>Reason</p>
                  <p className="text-xs font-black" style={{ color: DANGER, ...T }}>{reason}</p>
                  {(user && user.email) && (
                    <p className="text-[11px] mt-1" style={{ color: 'rgba(255,255,255,0.4)', ...T }}>
                      Account: {user.email}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase mb-1.5 text-center"
                    style={{ color: 'rgba(239,68,68,0.7)', ...T }}>
                    Type DELETE to confirm
                  </label>
                  <input
                    value={confirmText}
                    onChange={function(e) { setConfirmText(e.target.value.toUpperCase()); }}
                    placeholder="DELETE"
                    autoFocus
                    className="w-full px-3 py-2.5 rounded-xl text-sm text-center outline-none font-black"
                    style={{
                      background: 'rgba(239,68,68,0.06)',
                      border: `1px solid ${confirmText === 'DELETE' ? DANGER : 'rgba(239,68,68,0.2)'}`,
                      color: DANGER,
                      fontFamily: 'Barlow Condensed, sans-serif',
                      letterSpacing: '0.1em',
                    }} />
                </div>

                <button onClick={handleDelete} disabled={confirmText !== 'DELETE' || isDeleting}
                  className="w-full py-3 rounded-xl font-black uppercase text-sm transition-all"
                  style={{
                    background: confirmText === 'DELETE' ? DANGER : 'rgba(239,68,68,0.12)',
                    color: confirmText === 'DELETE' ? 'white' : 'rgba(239,68,68,0.4)',
                    userSelect: 'none',
                    ...T,
                  }}>
                  {isDeleting ? 'Deleting…' : 'Permanently Delete Account'}
                </button>
                <button onClick={function() { setStep(1); setConfirmText(''); }} disabled={isDeleting}
                  className="w-full py-2.5 rounded-xl font-black uppercase text-xs"
                  style={{ background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.4)', userSelect: 'none', ...T }}>
                  ← Back
                </button>
              </div>
            )}
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </>
  );
}