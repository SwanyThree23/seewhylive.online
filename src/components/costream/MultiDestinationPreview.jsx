import React, { useState } from 'react';
import { Plus, Radio } from 'lucide-react';
import DestinationTile from './DestinationTile';
import CoStreamInviteForm from './CoStreamInviteForm';

export default function MultiDestinationPreview({ destinations, currentUserId, onAdd, onToggleLive, health }) {
  var [showInvite, setShowInvite] = useState(false);

  function handleAdd(data) {
    onAdd(data);
    setShowInvite(false);
  }

  return (
    <div className="rounded-xl p-2 space-y-1.5"
      style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.07)' }}>
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-black uppercase tracking-widest flex items-center gap-1"
          style={{ color: 'rgba(255,255,255,0.5)', fontFamily: 'Barlow Condensed, sans-serif' }}>
          <Radio className="w-3 h-3" style={{ color: '#FFB800' }} /> Multi-destination preview
        </p>
        <button onClick={function() { setShowInvite(function(v) { return !v; }); }}
          className="flex items-center gap-1 px-1.5 py-0.5 rounded"
          style={{ background: 'rgba(255,184,0,0.1)', border: '1px solid rgba(255,184,0,0.3)', color: '#FFB800', fontFamily: 'Barlow Condensed, sans-serif', fontSize: 10, fontWeight: 900, cursor: 'pointer' }}>
          <Plus className="w-2.5 h-2.5" /> ADD
        </button>
      </div>

      {showInvite && <CoStreamInviteForm onSubmit={handleAdd} onClose={function() { setShowInvite(false); }} />}

      {destinations.length === 0 ? (
        <button onClick={function() { setShowInvite(true); }}
          className="w-full flex flex-col items-center justify-center gap-1 py-6 rounded-lg transition-all active:scale-[0.99]"
          style={{ background: 'rgba(255,184,0,0.05)', border: '1px dashed rgba(255,184,0,0.35)', cursor: 'pointer' }}>
          <div className="w-8 h-8 rounded-full flex items-center justify-center" style={{ background: 'rgba(255,184,0,0.15)' }}>
            <Plus className="w-4 h-4" style={{ color: '#FFB800' }} />
          </div>
          <span className="text-[11px] font-black" style={{ color: '#FFB800', fontFamily: 'Barlow Condensed, sans-serif' }}>
            Wire your first co-stream destination
          </span>
          <span className="text-[10px]" style={{ color: 'rgba(255,255,255,0.35)' }}>
            Every guest streams the panel to their own audience
          </span>
        </button>
      ) : (
        <div className="grid grid-cols-2 gap-1.5">
          {destinations.map(function(dest) {
            return (
              <DestinationTile
                key={dest.id}
                dest={dest}
                currentUserId={currentUserId}
                onToggleLive={onToggleLive}
                health={health && health[dest.id]}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}