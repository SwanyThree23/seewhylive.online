import React, { useState, useEffect, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { BarChart2, Plus, X, Zap } from 'lucide-react';
import { toast } from 'sonner';
var QUICK_TEMPLATES = [{
  q: 'How is the stream so far?',
  opts: ['🔥 Fire', '👍 Good', '😐 Okay', '💤 Boring']
}, {
  q: 'What should we do next?',
  opts: ['Keep going', 'Switch topics', 'Take a break', 'Viewer Q&A']
}, {
  q: 'Rate the vibe right now',
  opts: ['🔥 10/10', '💯 8/10', '👍 6/10', '😕 4/10']
}, {
  q: 'Should I do a giveaway?',
  opts: ['YES! 🎁', 'Maybe later', 'No thanks']
}];
export default function QuickPollLauncher({
  roomId,
  hostId,
  isHost,
  triggerOpen
}) {
  var [open, setOpen] = useState(false);
  var prevTrigger = useRef(triggerOpen);
  useEffect(function () {
    if (triggerOpen !== prevTrigger.current) {
      setOpen(true);
      prevTrigger.current = triggerOpen;
    }
  }, [triggerOpen]);
  var [custom, setCustom] = useState(false);
  var [question, setQuestion] = useState('');
  var [options, setOptions] = useState(['', '']);
  var [timeout, setTimeout_] = useState(function () {
    try {
      var s = localStorage.getItem('quickpoll_timeout');
      return s ? Number(s) : 60;
    } catch {
      return 60;
    }
  });
  var qc = useQueryClient();
  var TIMEOUT_OPTIONS = [{
    v: 30,
    l: '30s'
  }, {
    v: 60,
    l: '1m'
  }, {
    v: 120,
    l: '2m'
  }, {
    v: 300,
    l: '5m'
  }];
  var launchMutation = useMutation({
    mutationFn: function ({
      q,
      opts,
      t
    }) {
      return base44.entities.Poll.create({
        room_id: roomId,
        host_id: hostId,
        question: q,
        options: opts.filter(Boolean),
        status: 'active',
        timeout_seconds: t || 60,
        created_at: new Date().toISOString()
      });
    },
    onSuccess: function (poll) {
      toast.success('Poll launched! 📊');
      setOpen(false);
      setCustom(false);
      setQuestion('');
      setOptions(['', '']);
      qc.invalidateQueries(['polls', roomId]);
      if (hostId) {
        base44.entities.Activity.create({
          user_id: hostId,
          type: 'milestone',
          title: `Launched quick poll: ${poll && poll.question || question || 'Poll'}`
        }).catch(function () {});
      }
    },
    onError: function () {
      return toast.error('Failed to launch poll.');
    }
  });
  if (!isHost) return null;
  return <div className="relative">
      <button onClick={function () {
      return setOpen(function (v) {
        return !v;
      });
    }} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase transition-all active:scale-95" style={{
      fontFamily: 'Barlow Condensed, sans-serif',
      background: open ? 'rgba(255,184,0,0.25)' : 'rgba(255,184,0,0.1)',
      border: '1px solid rgba(255,184,0,0.3)',
      color: '#FFB800'
    }}>
        <BarChart2 className="w-3 h-3" /> Poll
      </button>

      <AnimatePresence>
        {open && <motion.div initial={{
        opacity: 0,
        scale: 0.9,
        y: 5
      }} animate={{
        opacity: 1,
        scale: 1,
        y: 0
      }} exit={{
        opacity: 0,
        scale: 0.9
      }} className="absolute bottom-full mb-2 right-0 z-50 rounded-2xl overflow-hidden" style={{
        background: '#03030A',
        border: '1px solid rgba(255,184,0,0.25)',
        width: 240,
        boxShadow: '0 8px 32px rgba(0,0,0,0.7)'
      }}>
            <div className="flex items-center justify-between px-3 py-2" style={{
          borderBottom: '1px solid rgba(255,255,255,0.06)'
        }}>
              <span className="text-[10px] font-black uppercase text-[#FFB800]" style={{
            fontFamily: 'Barlow Condensed, sans-serif'
          }}>
                Quick Poll
              </span>
              <button onClick={function () {
            return setOpen(false);
          }} className="text-white/30 hover:text-white transition-colors">
                <X className="w-3 h-3" />
              </button>
            </div>

            {!custom ? <div className="p-2 space-y-1">
                {QUICK_TEMPLATES.map(function (t, i) {
            return <button key={i} onClick={function () {
              return launchMutation.mutate({
                q: t.q,
                opts: t.opts,
                t: 60
              });
            }} disabled={launchMutation.isPending} className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-white/5 transition-all">
                    <p className="text-[11px] font-bold text-white">{t.q}</p>
                    <p className="text-[11px] text-white/30">{t.opts.join(' · ')}</p>
                  </button>;
          })}
                <button onClick={function () {
            return setCustom(true);
          }} className="w-full flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-[10px] font-bold transition-all" style={{
            color: '#FFB800'
          }}>
                  <Plus className="w-3 h-3" /> Custom poll
                </button>
              </div> : <div className="p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <button onClick={function () {
              return setCustom(false);
            }} className="text-[10px] text-white/30 hover:text-white transition-colors">← Back</button>
                  <div className="flex gap-1">
                    {TIMEOUT_OPTIONS.map(function (o) {
                return <button key={o.v} onClick={function () {
                  setTimeout_(o.v);
                  try {
                    localStorage.setItem('quickpoll_timeout', String(o.v));
                  } catch {}
                }} className="text-[10px] px-2 py-0.5 rounded font-black transition-all" style={{
                  background: timeout === o.v ? 'rgba(255,184,0,0.2)' : 'rgba(255,255,255,0.05)',
                  border: `1px solid ${timeout === o.v ? 'rgba(255,184,0,0.5)' : 'rgba(255,255,255,0.1)'}`,
                  color: timeout === o.v ? '#FFB800' : 'rgba(255,255,255,0.4)',
                  fontFamily: 'Barlow Condensed, sans-serif'
                }}>
                        {o.l}
                      </button>;
              })}
                  </div>
                </div>
                <input placeholder="Your question..." value={question} onChange={function (e) {
            return setQuestion(e.target.value);
          }} className="w-full text-[11px] px-2.5 py-2 rounded-lg text-white placeholder:text-white/30 outline-none" style={{
            background: 'rgba(255,255,255,0.06)',
            border: '1px solid rgba(255,255,255,0.1)'
          }} />
                {options.map(function (opt, i) {
            return <div key={i} className="flex gap-1 items-center">
                    <input placeholder={`Option ${i + 1}`} value={opt} onChange={function (e) {
                var next = [...options];
                next[i] = e.target.value;
                setOptions(next);
              }} className="flex-1 text-[11px] px-2.5 py-2 rounded-lg text-white placeholder:text-white/30 outline-none" style={{
                background: 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(255,255,255,0.1)'
              }} />
                    {options.length > 2 && <button onClick={function () {
                return setOptions(options.filter(function (_, j) {
                  return j !== i;
                }));
              }} className="w-6 h-6 flex items-center justify-center rounded text-white/30 hover:text-white/70 transition-colors" style={{
                background: 'rgba(255,255,255,0.05)'
              }}>
                        <X className="w-3 h-3" />
                      </button>}
                  </div>;
          })}
                {options.length < 5 && <button onClick={function () {
            return setOptions([...options, '']);
          }} className="text-[10px] text-[#FFB800] flex items-center gap-1">
                    <Plus className="w-3 h-3" /> Add option
                  </button>}
                <button onClick={function () {
            return launchMutation.mutate({
              q: question,
              opts: options,
              t: timeout
            });
          }} disabled={!question || options.filter(Boolean).length < 2 || launchMutation.isPending} className="w-full py-2 rounded-xl text-[11px] font-black uppercase transition-all disabled:opacity-40" style={{
            background: '#FFB800',
            color: '#fff',
            fontFamily: 'Barlow Condensed, sans-serif'
          }}>
                  <Zap className="w-3 h-3 inline mr-1" /> Launch Poll
                </button>
              </div>}
          </motion.div>}
      </AnimatePresence>
    </div>;
}