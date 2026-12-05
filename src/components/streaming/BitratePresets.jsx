import React from 'react';

var PRESETS = [
  { label: '4K Ultra', bitrate: 8000, resolution: '4K' },
  { label: 'HD Pro', bitrate: 5000, resolution: '1080p' },
  { label: 'Standard', bitrate: 3000, resolution: '720p' },
  { label: 'Mobile', bitrate: 1500, resolution: '480p' },
];

export default function BitratePresets({ selected, onChange }) {
  return (
    <div className="flex gap-1.5 flex-wrap">
      {PRESETS.map(function(preset) {
        return (
          <button
            key={preset.label}
            onClick={function() { onChange(preset.bitrate); }}
            style={{
              padding: '4px 10px',
              borderRadius: 6,
              border: selected === preset.bitrate ? '1px solid #FFB800' : '1px solid rgba(255,255,255,0.1)',
              background: selected === preset.bitrate ? 'rgba(255,184,0,0.15)' : 'rgba(255,255,255,0.03)',
              color: selected === preset.bitrate ? '#FFB800' : 'rgba(255,255,255,0.5)',
              fontSize: 11,
              fontFamily: 'Barlow Condensed, sans-serif',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {preset.label} <span style={{ opacity: 0.6 }}>{preset.resolution}</span>
          </button>
        );
      })}
    </div>
  );
}
