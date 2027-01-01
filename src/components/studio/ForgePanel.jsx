import React, { useCallback, useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { Sparkles, Loader2, Copy, Trash2, ChevronDown, ChevronUp } from 'lucide-react';

var PURPLE = '#A78BFA';
var GOLD = '#FFB800';
var T = { fontFamily: 'Barlow Condensed, sans-serif' };
var CARD = 'rgba(255,255,255,0.045)';

var KINDS = [
  { id: 'podcast', label: 'Podcast', hint: 'Episode script + takeaways' },
  { id: 'song', label: 'Song', hint: 'Lyrics + production notes' },
  { id: 'drama', label: 'Mini Drama', hint: 'Scene-by-scene script' },
  { id: 'notes', label: 'Briefing', hint: 'NotebookLM-style notes' },
];

function rows(res) {
  if (!res) return [];
  return Array.isArray(res) ? res : (res.items || []);
}

/** Turns a saved transcript into a podcast, song, mini drama or briefing. */
export default function ForgePanel({ user, roomId, refreshKey }) {
  var [transcripts, setTranscripts] = useState([]);
  var [creations, setCreations] = useState([]);
  var [selectedId, setSelectedId] = useState('');
  var [busyKind, setBusyKind] = useState(null);
  var [openId, setOpenId] = useState(null);

  var load = useCallback(function() {
    if (!user) return;
    base44.entities.RoomTranscript.filter({ host_id: user.id }, { sort: '-created_date', limit: 30 })
      .then(function(res) {
        var list = rows(res);
        setTranscripts(list);
        setSelectedId(function(prev) { return prev || (list[0] && list[0].id) || ''; });
      })
      .catch(function() {});
    base44.entities.AICreation.filter({ host_id: user.id }, { sort: '-created_date', limit: 30 })
      .then(function(res) { setCreations(rows(res)); })
      .catch(function() {});
  }, [user && user.id]);

  useEffect(function() { load(); }, [load, refreshKey]);

  async function generate(kind) {
    if (!selectedId) { toast.error('Save or pick a transcript first.'); return; }
    setBusyKind(kind);
    try {
      var res = await base44.functions.invoke('forgeFromTranscript', { transcriptId: selectedId, kind });
      var creation = res && res.data && res.data.creation;
      if (!creation) throw new Error((res && res.data && res.data.error) || 'Nothing came back from the studio.');
      setCreations(function(prev) { return [creation, ...prev]; });
      setOpenId(creation.id);
      toast.success(creation.title + ' is ready.');
    } catch (e) {
      toast.error((e && e.message) || 'Could not generate that yet.');
    } finally {
      setBusyKind(null);
    }
  }

  async function remove(id) {
    try {
      await base44.entities.AICreation.delete(id);
      setCreations(function(prev) { return prev.filter(function(c) { return c.id !== id; }); });
      toast.success('Removed.');
    } catch (e) {
      toast.error('Could not remove it.');
    }
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Copied.');
    } catch (e) {
      toast.error('Could not copy — select the text and copy it.');
    }
  }

  var selected = transcripts.find(function(t) { return t.id === selectedId; });

  return (
    <div className="rounded-2xl p-4" style={{ background: CARD, border: '1px solid rgba(139,92,246,0.28)' }}>
      <h2 className="text-[17px] font-black mb-1" style={{ ...T, color: '#fff' }}>2 · Forge it into content</h2>
      <p className="text-[13px] mb-3" style={{ ...T, color: 'rgba(255,255,255,0.45)', lineHeight: 1.5 }}>
        Pick a transcript, then choose what to make. Everything is saved to your studio library.
      </p>

      {transcripts.length === 0 ? (
        <p className="text-[13px] py-2" style={{ ...T, color: 'rgba(255,255,255,0.4)' }}>
          No transcripts yet — capture one above.
        </p>
      ) : (
        <div className="flex gap-2 overflow-x-auto pb-2 mb-3" style={{ scrollbarWidth: 'none' }}>
          {transcripts.map(function(t) {
            var active = t.id === selectedId;
            return (
              <button key={t.id} type="button" onClick={function() { setSelectedId(t.id); }}
                className="shrink-0 rounded-xl px-3 py-2 text-left active:scale-[0.98] transition-all"
                style={{
                  minHeight: 44, minWidth: 150, maxWidth: 200,
                  background: active ? 'rgba(255,184,0,0.14)' : 'rgba(255,255,255,0.04)',
                  border: '1px solid ' + (active ? 'rgba(255,184,0,0.5)' : 'rgba(255,255,255,0.1)'),
                }}>
                <span className="block text-[13px] font-bold truncate" style={{ ...T, color: active ? GOLD : '#fff' }}>
                  {t.room_title || 'Room transcript'}
                </span>
                <span className="block text-[12px]" style={{ ...T, color: 'rgba(255,255,255,0.4)' }}>
                  {t.word_count || 0} words
                </span>
              </button>
            );
          })}
        </div>
      )}

      {selected && (
        <p className="text-[12px] mb-3 line-clamp-2" style={{ ...T, color: 'rgba(255,255,255,0.35)', lineHeight: 1.4 }}>
          {String(selected.text || '').slice(0, 160)}…
        </p>
      )}

      <div className="grid grid-cols-2 gap-2 mb-4">
        {KINDS.map(function(k) {
          var busy = busyKind === k.id;
          return (
            <button key={k.id} type="button" onClick={function() { generate(k.id); }}
              disabled={!selectedId || !!busyKind}
              className="rounded-xl px-3 py-2.5 text-left active:scale-[0.98] transition-all disabled:opacity-40"
              style={{ minHeight: 60, background: 'rgba(139,92,246,0.14)', border: '1px solid rgba(139,92,246,0.35)' }}>
              <span className="flex items-center gap-1.5 text-[14px] font-black" style={{ ...T, color: PURPLE }}>
                {busy ? <Loader2 className="animate-spin" style={{ width: 13, height: 13 }} /> : <Sparkles style={{ width: 13, height: 13 }} />}
                {k.label}
              </span>
              <span className="block text-[12px] mt-0.5" style={{ ...T, color: 'rgba(255,255,255,0.42)' }}>{k.hint}</span>
            </button>
          );
        })}
      </div>

      {creations.length > 0 && (
        <div>
          <p className="text-[12px] uppercase tracking-widest mb-2" style={{ ...T, color: 'rgba(255,255,255,0.4)' }}>
            Your studio library
          </p>
          <div className="space-y-2">
            {creations.map(function(c) {
              var open = openId === c.id;
              return (
                <div key={c.id} className="rounded-xl overflow-hidden" style={{ background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.08)' }}>
                  <button type="button" onClick={function() { setOpenId(open ? null : c.id); }}
                    className="w-full flex items-center gap-2 px-3 text-left" style={{ minHeight: 48 }}>
                    <span className="text-[12px] font-black uppercase shrink-0 px-1.5 py-0.5 rounded"
                      style={{ ...T, background: 'rgba(139,92,246,0.2)', color: PURPLE }}>
                      {c.kind}
                    </span>
                    <span className="flex-1 min-w-0 text-[13px] font-bold truncate" style={{ ...T, color: '#fff' }}>{c.title}</span>
                    {open ? <ChevronUp style={{ width: 15, height: 15, color: 'rgba(255,255,255,0.4)' }} />
                      : <ChevronDown style={{ width: 15, height: 15, color: 'rgba(255,255,255,0.4)' }} />}
                  </button>
                  {open && (
                    <div className="px-3 pb-3">
                      {c.summary && (
                        <p className="text-[13px] mb-2" style={{ ...T, color: 'rgba(255,255,255,0.55)', lineHeight: 1.5 }}>{c.summary}</p>
                      )}
                      <pre className="text-[13px] whitespace-pre-wrap break-words max-h-72 overflow-y-auto rounded-lg p-2.5"
                        style={{ ...T, background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.8)', lineHeight: 1.55 }}>
                        {c.body}
                      </pre>
                      <div className="flex gap-2 mt-2">
                        <button type="button" onClick={function() { copy(c.title + '\n\n' + c.body); }}
                          className="flex-1 flex items-center justify-center gap-1.5 rounded-lg py-2 text-[13px] font-bold active:scale-[0.98]"
                          style={{ minHeight: 44, ...T, background: 'rgba(255,184,0,0.14)', border: '1px solid rgba(255,184,0,0.35)', color: GOLD }}>
                          <Copy style={{ width: 13, height: 13 }} /> Copy
                        </button>
                        <button type="button" onClick={function() { remove(c.id); }}
                          className="flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-[13px] font-bold active:scale-[0.98]"
                          style={{ minHeight: 44, ...T, background: 'rgba(255,32,64,0.12)', border: '1px solid rgba(255,32,64,0.3)', color: '#FF5C7A' }}>
                          <Trash2 style={{ width: 13, height: 13 }} />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}