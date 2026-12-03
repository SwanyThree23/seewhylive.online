import React from 'react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import { GripVertical, Crown } from 'lucide-react';

/**
 * Host-only stage order control: drag a guest tile to change which one is the
 * main spotlight and which sit in the side panel.
 */
export default function StageOrderPanel({ participants = [], onReorder }) {
  var onStage = participants
    .filter(function(p) { return p && ['host', 'co-host', 'speaker', 'guest'].includes(p.role); })
    .sort(function(a, b) { return (a.stage_order ?? 999) - (b.stage_order ?? 999); });

  if (onStage.length < 2) return null;

  function handleDragEnd(result) {
    if (!result.destination || result.destination.index === result.source.index) return;
    var next = onStage.slice();
    var moved = next.splice(result.source.index, 1)[0];
    next.splice(result.destination.index, 0, moved);
    onReorder(next);
  }

  return (
    <div className="rounded-xl p-2"
      style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.07)' }}>
      <p className="text-[10px] font-black uppercase tracking-widest mb-1 flex items-center gap-1"
        style={{ color: 'rgba(255,255,255,0.5)', fontFamily: 'Barlow Condensed, sans-serif' }}>
        <GripVertical className="w-3 h-3" style={{ color: '#FFB800' }} /> Reorder stage
      </p>

      <DragDropContext onDragEnd={handleDragEnd}>
        <Droppable droppableId="stage-order">
          {function(provided) {
            return (
              <div ref={provided.innerRef} {...provided.droppableProps} className="space-y-1">
                {onStage.map(function(p, index) {
                  return (
                    <Draggable key={p.id} draggableId={String(p.id)} index={index}>
                      {function(prov, snapshot) {
                        return (
                          <div
                            ref={prov.innerRef}
                            {...prov.draggableProps}
                            {...prov.dragHandleProps}
                            aria-label={'Reorder ' + (p.user_name || 'guest')}
                            className="flex items-center gap-1.5 px-1.5 py-1 rounded-lg"
                            style={{
                              ...prov.draggableProps.style,
                              background: snapshot.isDragging ? 'rgba(255,184,0,0.18)' : 'rgba(3,3,10,0.4)',
                              border: '1px solid ' + (index === 0 ? 'rgba(255,184,0,0.4)' : 'rgba(255,255,255,0.06)'),
                              minHeight: 34,
                            }}>
                            <GripVertical style={{ width: 12, height: 12, color: 'rgba(255,255,255,0.35)' }} />
                            <span className="text-[11px] font-bold text-white truncate flex-1 min-w-0">
                              {p.user_name || 'Guest'}
                            </span>
                            {index === 0 ? (
                              <span className="flex items-center gap-0.5 px-1.5 py-0.5 rounded"
                                style={{ background: 'rgba(255,184,0,0.18)', color: '#FFB800', fontFamily: 'Barlow Condensed, sans-serif', fontSize: 9, fontWeight: 900, letterSpacing: '0.06em' }}>
                                <Crown style={{ width: 8, height: 8 }} /> SPOTLIGHT
                              </span>
                            ) : (
                              <span className="text-[9px]" style={{ color: 'rgba(255,255,255,0.3)', fontFamily: 'DM Mono, monospace' }}>
                                side {index}
                              </span>
                            )}
                          </div>
                        );
                      }}
                    </Draggable>
                  );
                })}
                {provided.placeholder}
              </div>
            );
          }}
        </Droppable>
      </DragDropContext>
    </div>
  );
}