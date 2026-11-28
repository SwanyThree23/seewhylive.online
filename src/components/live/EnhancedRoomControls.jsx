import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Settings, ChevronDown, ChevronUp, Sliders } from 'lucide-react';
import EnhancedAudioMixer from './EnhancedAudioMixer';
import RoomBrandingEditor from './RoomBrandingEditor';

export default function EnhancedRoomControls({
  isHost,
  roomData,
  micMuted,
  onMicToggle,
  onAudioSettingsChange,
  onBrandingChange,
}) {
  var [expandedSection, setExpandedSection] = useState(function() { try { return localStorage.getItem('erc_section') || 'audio'; } catch(e) { return 'audio'; } });

  var toggleSection = function(section) {
    var next = expandedSection === section ? null : section;
    setExpandedSection(next);
    try { localStorage.setItem('erc_section', next || ''); } catch {}
  };

  return (
    <div className="space-y-2">
      {/* Audio Mixer Section */}
      <div className="bg-[rgba(3,3,10,0.95)] rounded-lg border border-[rgba(255,184,0,0.15)] overflow-hidden">
        <button
          onClick={() => toggleSection('audio')}
          className="w-full flex items-center justify-between px-4 py-3 hover:bg-white/5 transition-all"
        >
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-[#FFB800]" />
            <span className="text-sm font-semibold text-white">Audio & Sound</span>
          </div>
          {expandedSection === 'audio' ? <ChevronUp className="w-4 h-4 text-white/30" /> : <ChevronDown className="w-4 h-4 text-white/30" />}
        </button>

        <AnimatePresence>
          {expandedSection === 'audio' && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="px-3 pb-3 border-t border-white/5"
            >
              <EnhancedAudioMixer
                micMuted={micMuted}
                onMicToggle={onMicToggle}
                onAudioSettingsChange={onAudioSettingsChange}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Room Branding Section */}
      {isHost && (
        <div className="bg-[rgba(3,3,10,0.95)] rounded-lg border border-[rgba(255,184,0,0.15)] overflow-hidden">
          <button
            onClick={() => toggleSection('branding')}
            className="w-full flex items-center justify-between px-4 py-3 hover:bg-white/5 transition-all"
          >
            <div className="flex items-center gap-2">
              <Settings className="w-4 h-4 text-[#FFB800]" />
              <span className="text-sm font-semibold text-white">Room Customization</span>
              <span style={{ fontSize: 11, fontWeight: 900, padding: '2px 8px', borderRadius: 99, background: 'rgba(255,21,100,0.5)', color: '#FFB800' }}>PRO</span>
            </div>
            {expandedSection === 'branding' ? <ChevronUp className="w-4 h-4 text-white/30" /> : <ChevronDown className="w-4 h-4 text-white/30" />}
          </button>

          <AnimatePresence>
            {expandedSection === 'branding' && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="px-3 pb-3 border-t border-white/5"
              >
                <RoomBrandingEditor
                  roomData={roomData}
                  onBrandingChange={onBrandingChange}
                  isHost={isHost}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}