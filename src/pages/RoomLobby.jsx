import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { createPageUrl } from '../utils';
import {
  Camera, Mic, Eye, Radio, Users, ChevronLeft, Video, ShieldCheck, Loader2, Mic2,
  Link2, Check
} from 'lucide-react';

var GOLD = '#FFB800';
var ACC = '#FF1564';
var CARD = 'rgba(255,255,255,0.045)';
var BD = 'rgba(255,184,0,0.18)';
var T = { fontFamily: 'Barlow Condensed, sans-serif' };

function ActionButton({ icon: Icon, label, hint, onClick, disabled, primary, accent }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="w-full flex items-center gap-3 rounded-2xl px-4 text-left transition-all duration-150 active:scale-[0.98] disabled:opacity-50"
      style={{
        minHeight: 60,
        background: primary
          ? `linear-gradient(135deg, ${accent ? ACC : '#B37F00'}, ${accent ? '#C7004A' : GOLD})`
          : CARD,
        border: `1px solid ${primary ? 'rgba(255,255,255,0.18)' : BD}`,
        color: primary ? '#0B0B12' : '#fff',
      }}>
      <span className="shrink-0 flex items-center justify-center rounded-xl"
        style={{
          width: 40, height: 40,
          background: primary ? 'rgba(0,0,0,0.16)' : 'rgba(255,184,0,0.12)',
          border: `1px solid ${primary ? 'rgba(0,0,0,0.12)' : 'rgba(255,184,0,0.28)'}`,
        }}>
        <Icon style={{ width: 19, height: 19, color: primary ? '#0B0B12' : GOLD }} />
      </span>
      <span className="min-w-0 flex-1 py-3">
        <span className="block text-[15px] font-black uppercase tracking-wide" style={{ ...T, lineHeight: 1.2 }}>
          {label}
        </span>
        {hint && (
          <span className="block text-[13px] mt-0.5"
            style={{ ...T, color: primary ? 'rgba(11,11,18,0.65)' : 'rgba(255,255,255,0.45)' }}>
            {hint}
          </span>
        )}
      </span>
    </button>
  );
}

export default function RoomLobby() {
  var navigate = useNavigate();
  var params = new URLSearchParams(window.location.search);
  var roomId = params.get('id');

  var [room, setRoom] = useState(null);
  var [step, setStep] = useState('perm');       // perm | choice
  var [granted, setGranted] = useState(null);   // 'cam+mic' | 'mic' | 'watch'
  var [busy, setBusy] = useState(null);
  var [error, setError] = useState('');
  var [copied, setCopied] = useState(false);
  // Consent — being recorded, and (separately, opt-in) selling the replay.
  var [consentRecord, setConsentRecord] = useState(true);
  var [consentSell, setConsentSell] = useState(false);
  var previewRef = useRef(null);
  var streamRef = useRef(null);

  useEffect(function() {
    if (!roomId) return;
    // Someone who already picked how they join goes straight into the room —
    // clicking a live room opens the live room, not a lobby every time.
    var saved = null;
    try { saved = localStorage.getItem('swl_lobby_mode'); } catch (e) {}
    if (saved === 'audience' || saved === 'panel') {
      navigate(createPageUrl('Room') + '?id=' + encodeURIComponent(roomId) + '&join=' + saved, { replace: true });
      return;
    }
    base44.entities.Room.get(roomId).then(setRoom).catch(function() {});
  }, [roomId]);

  useEffect(function() { return function() { stopStream(); }; }, []);

  // Attach the granted camera stream to the preview once the choice step renders
  useEffect(function() {
    if (step !== 'choice' || granted !== 'cam+mic') return;
    var v = previewRef.current;
    if (v && streamRef.current) {
      v.srcObject = streamRef.current;
      v.play().catch(function() {});
    }
  }, [step, granted]);

  function stopStream() {
    if (streamRef.current) streamRef.current.getTracks().forEach(function(t) { t.stop(); });
    streamRef.current = null;
  }

  async function askCamera() {
    setBusy('cam'); setError('');
    try {
      var stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
      stopStream();
      streamRef.current = stream;
      try { localStorage.setItem('swl_perms_granted_v1', 'cam+mic'); } catch (e) {}
      setGranted('cam+mic');
      setStep('choice');
    } catch (e) {
      setError('Camera & microphone access was blocked. Allow it in your browser, or continue with audio only.');
    } finally { setBusy(null); }
  }

  async function askMic() {
    setBusy('mic'); setError('');
    try {
      var stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach(function(t) { t.stop(); });
      try { localStorage.setItem('swl_perms_granted_v1', 'mic'); } catch (e) {}
      setGranted('mic');
    } catch (e) {
      setError("Microphone access was blocked. You can still watch and listen.");
      setGranted('watch');
    } finally { setBusy(null); }
  }

  function watchOnly() {
    setError('');
    setGranted('watch');
    setStep('choice');
  }

  // Record this person's consent for the room before they go in. Being recorded
  // and selling the replay are two separate answers, and selling is off unless
  // they turn it on. The server refuses to list a replay unless everyone agreed.
  async function saveConsent() {
    try {
      var me = await base44.auth.me();
      if (!me || !me.id || !roomId) return;
      var existing = await base44.entities.RoomConsent.filter({ room_id: roomId, user_id: me.id });
      var row = (Array.isArray(existing) ? existing : (existing && existing.items) || [])[0];
      // The host needs to see this answer, so stamp the room's host on it.
      var hostId = (room && room.host_id) || '';
      if (!hostId) {
        try { var fresh = await base44.entities.Room.get(roomId); hostId = (fresh && fresh.host_id) || ''; } catch (e) {}
      }
      var data = {
        room_id: roomId,
        host_id: hostId,
        user_id: me.id,
        user_name: me.full_name || me.email || 'Guest',
        allow_recording: consentRecord,
        allow_selling: !!(consentRecord && consentSell),
        consented_at: new Date().toISOString(),
      };
      if (row) await base44.entities.RoomConsent.update(row.id, data);
      else await base44.entities.RoomConsent.create(data);
    } catch (e) {
      // A consent record that fails to save must not trap someone outside the room.
    }
  }

  async function enterRoom(mode) {
    stopStream();
    try { localStorage.setItem('swl_lobby_mode', mode); } catch (e) {}
    await saveConsent();
    navigate(createPageUrl('Room') + '?id=' + encodeURIComponent(roomId) + '&join=' + mode);
  }

  function go(page) {
    stopStream();
    navigate(createPageUrl(page));
  }

  // Invite someone on another device into the same room.
  async function copyInvite() {
    var url = window.location.origin + createPageUrl('RoomLobby') + '?id=' + encodeURIComponent(roomId);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(function() { setCopied(false); }, 1800);
    } catch (e) {
      setError('Could not copy the link — copy it from the address bar instead.');
    }
  }

  var title = room ? room.title : 'Live Room';
  var hostName = room && room.host_name ? room.host_name : '';
  var viewers = room ? (room.viewer_count || room.participant_count || 0) : 0;
  var status = room ? (room.status || 'live') : null;
  var isEnded = status === 'ended';

  return (
    <div className="min-h-screen w-full flex flex-col"
      style={{
        background: 'radial-gradient(900px 620px at 12% -10%, rgba(255,184,0,0.12), transparent 62%), radial-gradient(760px 560px at 92% 4%, rgba(255,21,100,0.12), transparent 60%), linear-gradient(165deg, #1B1F36 0%, #232844 48%, #2A2342 100%)',
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}>
      {/* Top bar */}
      <div className="flex items-center justify-between px-3" style={{ height: 56 }}>
        <button onClick={function() { stopStream(); navigate(createPageUrl('Discover')); }}
          className="flex items-center gap-1.5 rounded-xl px-2.5 active:scale-95 transition-all"
          style={{ minHeight: 44, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.09)', color: 'rgba(255,255,255,0.7)' }}>
          <ChevronLeft style={{ width: 18, height: 18 }} />
          <span className="text-[14px] font-bold uppercase tracking-wide" style={T}>Discover</span>
        </button>
        <div className="flex items-center gap-1.5 px-2.5 rounded-full" style={{ height: 30, background: 'rgba(255,21,100,0.14)', border: '1px solid rgba(255,21,100,0.4)' }}>
          <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: ACC }} />
          <span className="text-[13px] font-black" style={{ ...T, color: ACC, letterSpacing: '0.08em' }}>PRE-JOIN</span>
        </div>
      </div>

      <div className="flex-1 flex items-start justify-center px-4 pb-8">
        <div className="w-full max-w-md">

          {/* Room identity */}
          {roomId && (
            <div className="rounded-2xl px-4 py-3 mb-4" style={{ background: CARD, border: '1px solid rgba(255,255,255,0.08)' }}>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13px] uppercase tracking-widest" style={{ ...T, color: 'rgba(255,184,0,0.65)' }}>
                  You're joining
                </p>
                {status && (
                  <span className="px-2 py-0.5 rounded-full text-[12px] font-black uppercase shrink-0"
                    style={{
                      ...T,
                      letterSpacing: '0.08em',
                      background: isEnded ? 'rgba(255,255,255,0.08)' : status === 'live' ? 'rgba(255,32,64,0.16)' : 'rgba(255,184,0,0.14)',
                      border: `1px solid ${isEnded ? 'rgba(255,255,255,0.16)' : status === 'live' ? 'rgba(255,32,64,0.45)' : 'rgba(255,184,0,0.35)'}`,
                      color: isEnded ? 'rgba(255,255,255,0.5)' : status === 'live' ? '#FF5C7A' : GOLD,
                    }}>
                    {isEnded ? 'Ended' : status === 'live' ? '● Live' : 'Scheduled'}
                  </span>
                )}
              </div>
              <p className="text-[18px] font-black leading-tight mt-0.5" style={{ ...T, color: '#fff' }}>
                {title}
              </p>
              <div className="flex items-center gap-3 mt-1.5 flex-wrap" style={{ ...T, color: 'rgba(255,255,255,0.45)' }}>
                {hostName && (
                  <span className="flex items-center gap-1 text-[13px]">
                    <Radio style={{ width: 13, height: 13, color: GOLD }} />{hostName}
                  </span>
                )}
                <span className="flex items-center gap-1 text-[13px]">
                  <Users style={{ width: 13, height: 13, color: GOLD }} />
                  {viewers > 0
                    ? viewers.toLocaleString() + ' in the room'
                    : status === 'scheduled' ? 'Starts soon' : 'Be the first in'}
                </span>
              </div>
              <button onClick={copyInvite}
                className="flex items-center justify-center gap-1.5 w-full mt-3 rounded-xl active:scale-[0.98] transition-all"
                style={{ minHeight: 44, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: copied ? '#00FF88' : 'rgba(255,255,255,0.6)', ...T }}>
                {copied ? <Check style={{ width: 14, height: 14 }} /> : <Link2 style={{ width: 14, height: 14 }} />}
                <span className="text-[13px] font-bold uppercase tracking-wide">{copied ? 'Invite link copied' : 'Copy invite link'}</span>
              </button>
            </div>
          )}

          {!isEnded && step === 'perm' && (
            <div className="rounded-2xl px-5 py-6" style={{ background: 'rgba(11,11,18,0.55)', border: `1px solid ${BD}` }}>
              <div className="flex justify-center mb-4">
                <div className="flex items-center justify-center rounded-full"
                  style={{ width: 58, height: 58, background: 'rgba(255,184,0,0.12)', border: '1px solid rgba(255,184,0,0.3)' }}>
                  <Camera style={{ width: 25, height: 25, color: GOLD }} />
                </div>
              </div>
              <h1 className="text-[22px] font-black text-center leading-tight" style={{ ...T, color: '#fff' }}>
                Camera & Microphone
              </h1>
              <p className="text-center text-[14px] mt-1.5 mb-5" style={{ ...T, color: 'rgba(255,255,255,0.45)', lineHeight: 1.5 }}>
                Allow access now so you can join the panel. You can also join as an audience member.
              </p>

              <div className="space-y-2.5">
                <ActionButton
                  icon={busy === 'cam' ? Loader2 : Camera}
                  label={busy === 'cam' ? 'Requesting…' : 'Allow Camera & Mic'}
                  hint="Join the panel on camera"
                  onClick={askCamera}
                  disabled={!!busy}
                  primary
                />
                <ActionButton
                  icon={busy === 'mic' ? Loader2 : Mic}
                  label={busy === 'mic' ? 'Requesting…' : 'Audio Only'}
                  hint="Speak without video"
                  onClick={askMic}
                  disabled={!!busy}
                />
                <ActionButton
                  icon={Eye}
                  label="Just Watch"
                  hint="No permission needed — listen and chat"
                  onClick={watchOnly}
                  disabled={!!busy}
                />
              </div>

              {error && (
                <p className="text-[13px] mt-3 leading-snug" style={{ ...T, color: '#FF8C8C' }}>{error}</p>
              )}

              <p className="flex items-center justify-center gap-1.5 text-[13px] mt-4"
                style={{ ...T, color: 'rgba(255,255,255,0.3)' }}>
                <ShieldCheck style={{ width: 13, height: 13 }} />
                You can change this any time inside the room
              </p>
            </div>
          )}

          {!isEnded && step === 'choice' && (
            <div className="rounded-2xl px-5 py-6" style={{ background: 'rgba(11,11,18,0.55)', border: `1px solid ${BD}` }}>
              {granted === 'cam+mic' && (
                <div className="relative w-full rounded-xl overflow-hidden mb-4"
                  style={{ aspectRatio: '16/9', background: '#07070F', border: '1px solid rgba(255,184,0,0.25)' }}>
                  <video ref={previewRef} autoPlay playsInline muted
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                  <span className="absolute top-1.5 left-2 px-1.5 py-0.5 rounded text-[12px] font-black"
                    style={{ ...T, background: 'rgba(0,255,136,0.14)', border: '1px solid rgba(0,255,136,0.35)', color: '#00FF88' }}>
                    ● PREVIEW
                  </span>
                </div>
              )}

              <h1 className="text-[22px] font-black leading-tight" style={{ ...T, color: '#fff' }}>
                {roomId ? 'How do you want to join?' : 'Join or create'}
              </h1>
              <p className="text-[14px] mt-1 mb-5" style={{ ...T, color: 'rgba(255,255,255,0.45)', lineHeight: 1.5 }}>
                {granted === 'watch'
                  ? 'You chose to watch only — you can still create your own room.'
                  : granted === 'mic'
                    ? 'Your microphone is ready. Camera turns on when you join the panel.'
                    : 'Your camera and microphone are ready.'}
              </p>

              {roomId && (
                <div className="rounded-xl px-3 py-2.5 mb-4" style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
                  <p className="text-[12px] uppercase tracking-widest mb-2" style={{ ...T, color: 'rgba(255,184,0,0.6)' }}>
                    Your consent
                  </p>
                  <button type="button" onClick={function() { setConsentRecord(function(v) { return !v; }); }}
                    className="w-full flex items-start gap-2.5 py-2 text-left" style={{ minHeight: 44 }}>
                    <span className="mt-0.5 w-5 h-5 rounded-md flex items-center justify-center shrink-0"
                      style={{ background: consentRecord ? GOLD : 'transparent', border: '1px solid ' + (consentRecord ? GOLD : 'rgba(255,255,255,0.3)'), color: '#0B0B12' }}>
                      {consentRecord && <Check style={{ width: 13, height: 13 }} />}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[14px] font-bold" style={{ ...T, color: '#fff' }}>Record me</span>
                      <span className="block text-[13px]" style={{ ...T, color: 'rgba(255,255,255,0.45)' }}>
                        This room is recorded and transcribed for the host's recap.
                      </span>
                    </span>
                  </button>
                  <button type="button" disabled={!consentRecord} onClick={function() { setConsentSell(function(v) { return !v; }); }}
                    className="w-full flex items-start gap-2.5 py-2 text-left disabled:opacity-40" style={{ minHeight: 44 }}>
                    <span className="mt-0.5 w-5 h-5 rounded-md flex items-center justify-center shrink-0"
                      style={{ background: consentSell && consentRecord ? GOLD : 'transparent', border: '1px solid ' + (consentSell && consentRecord ? GOLD : 'rgba(255,255,255,0.3)'), color: '#0B0B12' }}>
                      {consentSell && consentRecord && <Check style={{ width: 13, height: 13 }} />}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[14px] font-bold" style={{ ...T, color: '#fff' }}>Allow selling the replay</span>
                      <span className="block text-[13px]" style={{ ...T, color: 'rgba(255,255,255,0.45)' }}>
                        Off by default. Only on if you turn it on here.
                      </span>
                    </span>
                  </button>
                </div>
              )}

              <div className="space-y-2.5">
                {roomId && (
                  <>
                    <ActionButton
                      icon={Users}
                      label="Join as Audience"
                      hint="Watch, listen and chat from the crowd"
                      onClick={function() { enterRoom('audience'); }}
                      primary
                    />
                    <ActionButton
                      icon={Video}
                      label="Join the Panel"
                      hint={granted === 'watch' ? 'Camera will be requested next' : 'Go on stage with your camera'}
                      onClick={function() { enterRoom('panel'); }}
                    />
                  </>
                )}
                {!roomId && (
                  <ActionButton
                    icon={Eye}
                    label="Find a Live Room"
                    hint="Browse what's live on Discover"
                    onClick={function() { go('Discover'); }}
                    primary
                  />
                )}
                <ActionButton
                  icon={Radio}
                  label="Create a Room"
                  hint="Start your own live room"
                  onClick={function() { go('GoLive'); }}
                  accent={!roomId}
                  primary={!roomId}
                />
                <ActionButton
                  icon={Mic2}
                  label="Create a Panel"
                  hint="Open the green room and bring guests on"
                  onClick={function() { go('GreenroomEnhanced'); }}
                />
              </div>

              <button onClick={function() { stopStream(); setStep('perm'); setGranted(null); }}
                className="w-full text-center text-[13px] mt-4 underline"
                style={{ ...T, color: 'rgba(255,255,255,0.35)', minHeight: 44 }}>
                Change permission
              </button>
            </div>
          )}

          {isEnded && (
            <div className="rounded-2xl px-5 py-6" style={{ background: 'rgba(11,11,18,0.55)', border: `1px solid ${BD}` }}>
              <h1 className="text-[22px] font-black leading-tight" style={{ ...T, color: '#fff' }}>
                This room has ended
              </h1>
              <p className="text-[14px] mt-1 mb-5" style={{ ...T, color: 'rgba(255,255,255,0.45)', lineHeight: 1.5 }}>
                The host wrapped up this session. Jump into another live room, or start your own.
              </p>
              <div className="space-y-2.5">
                <ActionButton
                  icon={Eye}
                  label="Find a Live Room"
                  hint="See who's live on Discover"
                  onClick={function() { go('Discover'); }}
                  primary
                />
                <ActionButton
                  icon={Radio}
                  label="Create a Room"
                  hint="Start your own live room"
                  onClick={function() { go('GoLive'); }}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}