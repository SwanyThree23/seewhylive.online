import React, { useCallback, useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { ShieldCheck, ShieldX, Loader2, DollarSign, Check } from 'lucide-react';

var GOLD = '#FFB800';
var GREEN = '#00FF88';
var RED = '#FF5C7A';
var T = { fontFamily: 'Barlow Condensed, sans-serif' };
var CARD = 'rgba(255,255,255,0.045)';

function rows(res) {
  if (!res) return [];
  return Array.isArray(res) ? res : (res.items || []);
}

/**
 * Consent for the room, and the only place a replay can be listed for sale.
 * Being recorded and selling the replay are separate answers; the server
 * (publishReplaySale) refuses to list a replay unless everyone agreed.
 */
export default function ReplayConsentPanel({ roomId, user, hostId }) {
  var [consents, setConsents] = useState([]);
  var [recordings, setRecordings] = useState([]);
  var [price, setPrice] = useState('5');
  var [busy, setBusy] = useState(null);

  var load = useCallback(function() {
    if (!roomId) return;
    base44.entities.RoomConsent.filter({ room_id: roomId }, { sort: '-created_date', limit: 100 })
      .then(function(res) { setConsents(rows(res)); }).catch(function() {});
    base44.entities.Recording.filter({ room_id: roomId }, { sort: '-created_date', limit: 10 })
      .then(function(res) { setRecordings(rows(res)); }).catch(function() {});
  }, [roomId]);

  useEffect(function() { load(); }, [load]);

  var mine = consents.find(function(c) { return user && c.user_id === user.id; });
  var everyoneSelling = consents.length > 0 && consents.every(function(c) { return c.allow_selling === true; });

  async function setMine(field, value) {
    if (!user) { toast.error('Sign in again to change your consent.'); return; }
    try {
      var data = { allow_recording: true, allow_selling: false, consented_at: new Date().toISOString() };
      data.allow_recording = field === 'allow_recording' ? value : (mine ? mine.allow_recording !== false : true);
      data.allow_selling = field === 'allow_selling' ? value : !!(mine && mine.allow_selling);
      if (!data.allow_recording) data.allow_selling = false;
      if (mine) await base44.entities.RoomConsent.update(mine.id, data);
      else await base44.entities.RoomConsent.create(Object.assign({
        room_id: roomId,
        host_id: hostId || '',
        user_id: user.id,
        user_name: user.full_name || user.email || 'Guest',
      }, data));
      load();
    } catch (e) {
      toast.error('Could not save your consent.');
    }
  }

  async function publish(recording, forSale) {
    setBusy(recording.id);
    try {
      var res = await base44.functions.invoke('publishReplaySale', {
        recordingId: recording.id,
        forSale: forSale,
        priceCents: Math.round(Number(price) * 100),
      });
      if (res && res.data && res.data.error) throw new Error(res.data.error);
      toast.success(forSale ? 'Replay listed for sale.' : 'Replay taken off sale.');
      load();
    } catch (e) {
      var msg = (e && e.response && e.response.data && e.response.data.error) || (e && e.message) || 'Could not change the sale.';
      toast.error(msg, { duration: 7000 });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="rounded-2xl p-4" style={{ background: CARD, border: '1px solid rgba(0,255,136,0.22)' }}>
      <h2 className="text-[17px] font-black mb-1" style={{ ...T, color: '#fff' }}>3 · Consent &amp; selling the replay</h2>
      <p className="text-[13px] mb-3" style={{ ...T, color: 'rgba(255,255,255,0.45)', lineHeight: 1.5 }}>
        Everyone in the room chooses for themselves. Selling stays off unless each person turns it on — the server checks before it lists anything.
      </p>

      {/* Your own answers */}
      <div className="rounded-xl px-3 py-2 mb-3" style={{ background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.08)' }}>
        <p className="text-[12px] uppercase tracking-widest mb-1.5" style={{ ...T, color: 'rgba(255,255,255,0.4)' }}>Your answers</p>
        <button type="button" onClick={function() { setMine('allow_recording', !(mine && mine.allow_recording !== false)); }}
          className="w-full flex items-center gap-2 py-1.5 text-left" style={{ minHeight: 44 }}>
          <span className="w-5 h-5 rounded-md flex items-center justify-center shrink-0"
            style={{ background: (mine && mine.allow_recording !== false) ? GOLD : 'transparent', border: '1px solid rgba(255,255,255,0.25)', color: '#0B0B12' }}>
            {(!mine || mine.allow_recording !== false) && <Check style={{ width: 13, height: 13 }} />}
          </span>
          <span className="text-[14px] font-bold" style={{ ...T, color: '#fff' }}>I agree to be recorded and transcribed</span>
        </button>
        <button type="button" onClick={function() { setMine('allow_selling', !(mine && mine.allow_selling)); }}
          className="w-full flex items-center gap-2 py-1.5 text-left" style={{ minHeight: 44 }}>
          <span className="w-5 h-5 rounded-md flex items-center justify-center shrink-0"
            style={{ background: (mine && mine.allow_selling) ? GOLD : 'transparent', border: '1px solid rgba(255,255,255,0.25)', color: '#0B0B12' }}>
            {(mine && mine.allow_selling) && <Check style={{ width: 13, height: 13 }} />}
          </span>
          <span className="text-[14px] font-bold" style={{ ...T, color: '#fff' }}>I allow my recording to be sold</span>
        </button>
      </div>

      {/* Everyone in the room */}
      <p className="text-[12px] uppercase tracking-widest mb-1.5" style={{ ...T, color: 'rgba(255,255,255,0.4)' }}>
        In this room · {consents.length}
      </p>
      <div className="space-y-1 mb-3">
        {consents.length === 0 && (
          <p className="text-[13px]" style={{ ...T, color: 'rgba(255,255,255,0.4)' }}>Nobody has answered yet.</p>
        )}
        {consents.map(function(c) {
          return (
            <div key={c.id} className="flex items-center gap-2 py-1">
              {c.allow_selling
                ? <ShieldCheck style={{ width: 14, height: 14, color: GREEN, flexShrink: 0 }} />
                : <ShieldX style={{ width: 14, height: 14, color: RED, flexShrink: 0 }} />}
              <span className="flex-1 min-w-0 text-[13px] font-bold truncate" style={{ ...T, color: 'rgba(255,255,255,0.8)' }}>
                {c.user_name || 'Guest'}
              </span>
              <span className="text-[11px] uppercase font-black shrink-0" style={{ ...T, color: c.allow_selling ? GREEN : 'rgba(255,255,255,0.35)' }}>
                {c.allow_selling ? 'Can sell' : 'No selling'}
              </span>
            </div>
          );
        })}
      </div>

      {/* The replay itself */}
      <p className="text-[12px] uppercase tracking-widest mb-1.5" style={{ ...T, color: 'rgba(255,255,255,0.4)' }}>
        The replay
      </p>
      {recordings.length === 0 ? (
        <p className="text-[13px]" style={{ ...T, color: 'rgba(255,255,255,0.4)' }}>
          No replay recorded for this room yet — start a recording inside the room first.
        </p>
      ) : (
        <div className="space-y-2">
          {recordings.map(function(r) {
            var working = busy === r.id;
            return (
              <div key={r.id} className="rounded-xl px-3 py-2.5" style={{ background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.08)' }}>
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 text-[13px] font-bold truncate" style={{ ...T, color: '#fff' }}>{r.title || 'Replay'}</span>
                  <span className="shrink-0 text-[11px] font-black uppercase px-1.5 py-0.5 rounded"
                    style={{ ...T, background: r.for_sale ? 'rgba(0,255,136,0.16)' : 'rgba(255,255,255,0.06)', color: r.for_sale ? GREEN : 'rgba(255,255,255,0.4)' }}>
                    {r.for_sale ? 'On sale' : 'Not for sale'}
                  </span>
                </div>
                {r.for_sale && (
                  <p className="text-[12px] mt-1" style={{ ...T, color: 'rgba(255,255,255,0.45)' }}>
                    ${((r.price_cents || 0) / 100).toFixed(2)} · you keep ${((r.creator_cents || 0) / 100).toFixed(2)} (90%)
                  </p>
                )}
                <div className="flex items-center gap-2 mt-2">
                  <span className="flex items-center gap-1 rounded-lg px-2 shrink-0"
                    style={{ minHeight: 44, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}>
                    <DollarSign style={{ width: 13, height: 13, color: GOLD }} />
                    <input value={price} onChange={function(e) { setPrice(e.target.value); }} inputMode="decimal"
                      className="w-12 bg-transparent outline-none text-[14px] font-bold"
                      style={{ color: '#fff', ...T }} aria-label="Replay price in dollars" />
                  </span>
                  <button type="button" onClick={function() { publish(r, !r.for_sale); }}
                    disabled={working || (!r.for_sale && !everyoneSelling)}
                    className="flex-1 flex items-center justify-center gap-1.5 rounded-lg text-[13px] font-black uppercase active:scale-[0.98] disabled:opacity-40"
                    style={{ minHeight: 44, ...T, background: r.for_sale ? 'rgba(255,32,64,0.14)' : 'rgba(0,255,136,0.14)', border: '1px solid ' + (r.for_sale ? 'rgba(255,32,64,0.35)' : 'rgba(0,255,136,0.35)'), color: r.for_sale ? RED : GREEN }}>
                    {working && <Loader2 className="animate-spin" style={{ width: 13, height: 13 }} />}
                    {r.for_sale ? 'Take off sale' : 'List for sale'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!everyoneSelling && consents.length > 0 && (
        <p className="text-[12px] mt-2" style={{ ...T, color: 'rgba(255,184,0,0.65)', lineHeight: 1.45 }}>
          Listing unlocks when everyone in the room has allowed selling.
        </p>
      )}
    </div>
  );
}