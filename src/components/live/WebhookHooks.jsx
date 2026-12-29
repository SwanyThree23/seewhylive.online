import React, { useState, useEffect } from 'react';
import { Webhook, Plus, Trash2, ChevronDown } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import { API_BASE, ensureMediaToken, authHeaders } from '@/lib/ingestApi';

// Real webhooks: saved on the server (/api/outbound-webhooks), which signs
// every POST (x-seewhy-signature: sha256=HMAC of the body with your secret)
// and never sends to private addresses.
var EVENTS = [
  { id: 'room.started', label: 'Stream Started', color: 'text-[#00FF88]' },
  { id: 'room.ended', label: 'Stream Ended', color: 'text-[#FF2040]' },
  { id: 'user.joined', label: 'Viewer Joined', color: 'text-blue-400' },
  { id: 'tip.received', label: 'Tip Received', color: 'text-[#FFB800]' },
  { id: 'hand.raised', label: 'Hand Raised', color: 'text-white/60' },
  { id: 'battle.result', label: 'Battle Result', color: 'text-[#FF8C00]' },
  { id: 'clip.ready', label: 'Clip Ready', color: 'text-[#00FF88]' },
  { id: 'ticket.purchased', label: 'Ticket Bought', color: 'text-[#FF8C00]' },
];
async function call(path, method, body) {
  await ensureMediaToken();
  var r = await fetch(API_BASE + '/outbound-webhooks' + path, { method: method || 'GET', headers: Object.assign({ 'Content-Type': 'application/json' }, authHeaders()), body: body ? JSON.stringify(body) : undefined });
  var d = await r.json().catch(function () { return {}; });
  if (!r.ok) throw new Error(d.error || (r.status === 401 ? 'Sign in again to manage webhooks' : 'Couldn’t reach the server'));
  return d;
}
export default function WebhookHooks({
  roomId,
  isHost
}) {
  var [expanded, setExpanded] = useState(function () {
    try { return localStorage.getItem('webhook_expanded') === 'true'; } catch { return false; }
  });
  var [hooks, setHooks] = useState([]);
  var [loadErr, setLoadErr] = useState('');
  var [newUrl, setNewUrl] = useState('');
  var [selectedEvents, setSelectedEvents] = useState(['room.started', 'room.ended', 'tip.received']);
  var [testing, setTesting] = useState(null);
  var [secret, setSecret] = useState(null);   // shown once, right after adding
  useEffect(function () {
    if (!isHost || !expanded) return;
    call('').then(function (d) { setHooks(d.webhooks || []); setLoadErr(''); }, function (e) { setLoadErr(e.message); });
  }, [isHost, expanded]);
  if (!isHost) return null;
  var addHook = function () {
    var url = newUrl.trim();
    if (!/^https:\/\//i.test(url)) { toast.error('The webhook link must start with https://'); return; }
    call('', 'POST', { url: url, events: selectedEvents }).then(function (d) {
      setHooks(function (p) { return p.concat([{ id: d.id, url: d.url, events: d.events, active: true }]); });
      setSecret({ id: d.id, value: d.secret });
      setNewUrl('');
      toast.success('Webhook saved');
    }, function (e) { toast.error(e.message); });
  };
  var removeHook = function (id) {
    call('/' + encodeURIComponent(id), 'DELETE').then(function () {
      setHooks(function (p) { return p.filter(function (h) { return h.id !== id; }); });
      if (secret && secret.id === id) setSecret(null);
    }, function (e) { toast.error(e.message); });
  };
  var toggleHook = function (id) {
    var h = hooks.filter(function (x) { return x.id === id; })[0]; if (!h) return;
    call('/' + encodeURIComponent(id), 'PATCH', { active: !h.active }).then(function () {
      setHooks(function (p) { return p.map(function (x) { return x.id === id ? Object.assign({}, x, { active: !x.active }) : x; }); });
    }, function (e) { toast.error(e.message); });
  };
  var testHook = function (hook) {
    setTesting(hook.id);
    call('/' + encodeURIComponent(hook.id) + '/test', 'POST').then(function () {
      setTesting(null);
      toast.success('Test event sent. Check your tool to see it arrived.');
    }, function (e) { setTesting(null); toast.error(e.message); });
  };
  var toggleEvent = function (ev) {
    setSelectedEvents(function (p) { return p.includes(ev) ? p.filter(function (e) { return e !== ev; }) : p.concat([ev]); });
  };
  return <div className="bg-[rgba(255,184,0,0.04)] border border-[#FFB800]/15 rounded-xl overflow-hidden">
      <button onClick={function () {
      var n = !expanded;
      setExpanded(n);
      try {
        localStorage.setItem('webhook_expanded', String(n));
      } catch {}
    }} className="w-full flex items-center justify-between px-3 py-2.5 hover:bg-white/5 transition-colors">
        <div className="flex items-center gap-2">
          <Webhook className={`w-4 h-4 ${hooks.filter(function (h) {
          return h.active;
        }).length > 0 ? 'text-[#FFB800]' : 'text-white/40'}`} />
          <span className="text-xs font-semibold text-white/70">Stream Webhooks</span>
          {hooks.filter(function (h) {
          return h.active;
        }).length > 0 && <span className="text-[11px] bg-[#FF1564]/30 text-[#FFB800] border border-[#FFB800]/30/30 px-1.5 py-0.5 rounded-full font-bold">
              {hooks.filter(function (h) {
            return h.active;
          }).length} ACTIVE
            </span>}
        </div>
        <ChevronDown className={`w-3 h-3 text-white/30 transition-transform ${expanded ? 'rotate-180' : ''}`} />
      </button>

      <AnimatePresence>
        {expanded && <motion.div initial={{
        height: 0,
        opacity: 0
      }} animate={{
        height: 'auto',
        opacity: 1
      }} exit={{
        height: 0,
        opacity: 0
      }} className="overflow-hidden">
            <div className="px-3 pb-3 space-y-3 border-t border-white/5 pt-2">

              {/* Event selector */}
              <div>
                <p className="text-[10px] text-white/30 uppercase tracking-wider mb-1.5">Trigger Events</p>
                <div className="grid grid-cols-2 gap-1">
                  {EVENTS.map(function (ev) {
                return <button key={ev.id} onClick={function () {
                  return toggleEvent(ev.id);
                }} className={`flex items-center gap-1.5 px-2 py-1 rounded text-[10px] border transition-all ${selectedEvents.includes(ev.id) ? 'bg-white/10 border-white/20 text-white' : 'bg-transparent border-white/5 text-white/30 hover:border-white/15'}`}>
                      <div className={`w-1.5 h-1.5 rounded-full ${selectedEvents.includes(ev.id) ? 'bg-[#FFB800]' : 'bg-white/10'}`} />
                      <span className={ev.color}>{ev.label}</span>
                    </button>;
              })}
                </div>
              </div>

              {/* Add URL */}
              <div>
                <p className="text-[10px] text-white/30 uppercase tracking-wider mb-1.5">Endpoint URL</p>
                <div className="flex gap-1.5">
                  <input placeholder="https://your-server.com/webhook" value={newUrl} onChange={function (e) {
                return setNewUrl(e.target.value);
              }} className="flex-1 bg-white/5 border border-white/10 rounded px-2 py-1 text-[11px] text-white placeholder:text-white/20 outline-none focus:border-[#FFB800]/40" />
                  <button onClick={addHook} className="px-2 py-1 bg-[#FFB800]/20 text-[#FFB800] rounded border border-[#FFB800]/30 hover:bg-[#FFB800]/30 text-[10px] font-bold">
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {loadErr && <p role="alert" className="text-[11px] text-[#FF2040]">{loadErr}</p>}
              {secret && <div data-testid="webhook-secret" className="bg-black/40 rounded p-2 border border-[#FFB800]/30">
                  <p className="text-[10px] text-[#FFB800] font-bold mb-1">Signing secret (shown once, copy it now)</p>
                  <div className="flex gap-1.5 items-center">
                    <code className="flex-1 text-[10px] text-white/70 break-all">{secret.value}</code>
                    <button onClick={function () { if (navigator.clipboard) navigator.clipboard.writeText(secret.value).then(function () { toast.success('Secret copied'); }); }} className="text-[10px] px-1.5 py-0.5 rounded border border-[#FFB800]/30 text-[#FFB800]">Copy</button>
                    <button onClick={function () { setSecret(null); }} className="text-[10px] text-white/40">Done</button>
                  </div>
                  <p className="text-[10px] text-white/40 mt-1">Each POST has an x-seewhy-signature header: sha256= the HMAC of the body with this secret.</p>
                </div>}
              {/* Hook list */}
              {hooks.length > 0 && <div className="space-y-1.5">
                  <p className="text-[10px] text-white/30 uppercase tracking-wider">Registered Hooks</p>
                  {hooks.map(function (hook) {
              return <div key={hook.id} className="flex items-center gap-2 bg-white/5 rounded-lg px-2 py-1.5 border border-white/5">
                      <div onClick={function () {
                  return toggleHook(hook.id);
                }} style={{
                  width: 40,
                  height: 22,
                  borderRadius: 99,
                  background: hook.active ? '#FF1564' : 'rgba(255,255,255,0.1)',
                  position: 'relative',
                  cursor: 'pointer',
                  transition: 'background 0.2s',
                  flexShrink: 0
                }}>
                        <div style={{
                    position: 'absolute',
                    top: 3,
                    left: hook.active ? 21 : 3,
                    width: 16,
                    height: 16,
                    borderRadius: '50%',
                    background: '#fff',
                    transition: 'left 0.2s'
                  }} />
                      </div>
                      <span className="flex-1 text-[10px] text-white/50 truncate">{hook.url}</span>
                      <button onClick={function () {
                  return testHook(hook);
                }} disabled={testing === hook.id} className="text-[11px] px-1.5 py-0.5 rounded border border-[#FFB800]/25/40 text-[#FFB800] hover:bg-[#0F1428]/30">
                        {testing === hook.id ? '...' : 'Test'}
                      </button>
                      <button onClick={function () {
                  return removeHook(hook.id);
                }} className="text-[#FF2040]/50 hover:text-[#FF2040]">
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>;
            })}
                </div>}

              {/* Payload preview */}
              <details className="group">
                <summary className="text-[10px] text-white/25 cursor-pointer hover:text-white/40 list-none flex items-center gap-1">
                  <ChevronDown className="w-2.5 h-2.5 group-open:rotate-180 transition-transform" />
                  Sample payload
                </summary>
                <pre className="mt-1.5 bg-black/40 rounded p-2 text-[11px] text-white/30 overflow-x-auto">
{`{
  "event": "tip.received",
  "ts": 1767052800,
  "data": { ... }
}`}
                </pre>
              </details>

              <p className="text-[11px] text-white/20 italic">
                The server sends a signed POST to each active link when these things happen. Up to 10 links.
              </p>
            </div>
          </motion.div>}
      </AnimatePresence>
    </div>;
}