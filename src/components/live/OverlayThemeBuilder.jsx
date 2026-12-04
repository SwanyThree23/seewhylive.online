import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Palette, Save, Trash2, Copy, Check } from 'lucide-react';
import { toast } from 'sonner';
var G = '#FFB800';
var PANEL = '#0D1022';
var BORDER = 'rgba(255,184,0,0.18)';
var PRESETS = [{
  name: 'Gold Empire',
  colors: {
    primary: '#FFB800',
    secondary: '#FF8C00',
    accent: '#FFB800',
    bg: '#03030A'
  }
}, {
  name: 'Dark Crimson',
  colors: {
    primary: '#FF2040',
    secondary: '#FFB800',
    accent: '#FF8C00',
    bg: '#0F0808'
  }
}, {
  name: 'Arctic Blue',
  colors: {
    primary: '#5BA4D4',
    secondary: '#00FF88',
    accent: '#FFB800',
    bg: '#06101A'
  }
}, {
  name: 'Forest Chill',
  colors: {
    primary: '#00FF88',
    secondary: '#FFB800',
    accent: '#FFB800',
    bg: '#0A1510'
  }
}, {
  name: 'Sunset Blaze',
  colors: {
    primary: '#FF8C00',
    secondary: '#FF2040',
    accent: '#FFB800',
    bg: '#110A06'
  }
}, {
  name: 'Purple Haze',
  colors: {
    primary: '#9B5DA6',
    secondary: '#FFB800',
    accent: '#FFB800',
    bg: '#0C0818'
  }
}, {
  name: 'Midnight Gold',
  colors: {
    primary: '#FFB800',
    secondary: '#FFB800',
    accent: '#00FF88',
    bg: '#05050F'
  }
}, {
  name: 'Cyber Neon',
  colors: {
    primary: '#FFB800',
    secondary: '#FF2040',
    accent: '#00FF88',
    bg: '#03030A'
  }
}];
var COLOR_SLOTS = [{
  key: 'primary',
  label: 'Primary'
}, {
  key: 'secondary',
  label: 'Secondary'
}, {
  key: 'accent',
  label: 'Accent'
}, {
  key: 'bg',
  label: 'Background'
}];
function MiniPreview({
  colors
}) {
  return <div className="w-full h-16 rounded-lg overflow-hidden border flex items-stretch" style={{
    background: colors.bg,
    borderColor: `${colors.primary}30`
  }}>
      {/* Left sidebar bar */}
      <div className="w-2 flex-shrink-0" style={{
      background: `linear-gradient(180deg, ${colors.primary}, ${colors.secondary})`
    }} />
      <div className="flex-1 p-2 flex flex-col justify-between">
        {/* Viewer count */}
        <div className="flex items-center gap-1.5">
          <div className="w-1.5 h-1.5 rounded-full" style={{
          background: '#FF2040'
        }} />
          <div className="h-2 rounded w-8" style={{
          background: `${colors.primary}60`
        }} />
          <div className="h-2 rounded w-10 ml-auto" style={{
          background: `${colors.secondary}40`
        }} />
        </div>
        {/* Chat message strip */}
        <div className="h-2 rounded" style={{
        background: `${colors.accent}25`
      }} />
        {/* Progress bar */}
        <div className="h-1.5 rounded-full overflow-hidden" style={{
        background: 'rgba(255,255,255,0.06)'
      }}>
          <div className="h-full w-3/5 rounded-full" style={{
          background: `linear-gradient(90deg, ${colors.primary}80, ${colors.primary})`
        }} />
        </div>
      </div>
    </div>;
}
export default function OverlayThemeBuilder({
  creatorId
}) {
  var [selectedPreset, setSelectedPreset] = useState(function () {
    try {
      var s = localStorage.getItem('overlay_preset_idx');
      return s !== null ? Number(s) : 0;
    } catch {
      return 0;
    }
  });
  var [colors, setColors] = useState(function () {
    try {
      var s = localStorage.getItem('overlay_theme_colors');
      return s ? JSON.parse(s) : PRESETS[0].colors;
    } catch {
      return PRESETS[0].colors;
    }
  });
  var [themeName, setThemeName] = useState('');
  var [editingName, setEditingName] = useState(false);
  var [copiedKey, setCopiedKey] = useState(null);
  var queryClient = useQueryClient();
  var {
    data: layouts = []
  } = useQuery({
    queryKey: ['overlayLayouts', creatorId],
    queryFn: function () {
      return base44.entities.OverlayLayout.filter({
        creator_id: creatorId
      }, '-created_date');
    },
    enabled: !!creatorId
  });
  var saveThemeMutation = useMutation({
    mutationFn: async function () {
      var name = themeName.trim() || `${PRESETS[selectedPreset] && PRESETS[selectedPreset].name || 'Custom'} ${new Date().toLocaleDateString()}`;
      return base44.entities.OverlayLayout.create({
        creator_id: creatorId,
        name,
        preset_used: PRESETS[selectedPreset] && PRESETS[selectedPreset].name || 'Custom',
        elements: [{
          type: 'colors',
          data: colors
        }],
        is_active: false
      });
    },
    onSuccess: function (layout) {
      queryClient.invalidateQueries({
        queryKey: ['overlayLayouts', creatorId]
      });
      setThemeName('');
      toast.success(`Theme "${layout && layout.name}" saved!`);
      if (creatorId) {
        base44.entities.Activity.create({
          user_id: creatorId,
          type: 'milestone',
          title: `Saved overlay theme: ${layout && layout.name}`
        }).catch(function () {});
      }
    },
    onError: function () {
      return toast.error('Failed to save theme.');
    }
  });
  var deleteMutation = useMutation({
    mutationFn: function (id) {
      return base44.entities.OverlayLayout.delete(id);
    },
    onSuccess: function () {
      queryClient.invalidateQueries({
        queryKey: ['overlayLayouts', creatorId]
      });
      toast.success('Theme deleted.');
    },
    onError: function () {
      return toast.error('Failed to delete theme.');
    }
  });
  var applyLayout = function (layout) {
    var saved = layout.elements && layout.elements.find(function (e) {
      return e.type === 'colors';
    }) && layout.elements.find(function (e) {
      return e.type === 'colors';
    }).data;
    if (saved) setColors({
      ...PRESETS[0].colors,
      ...saved
    });
    toast.success(`Applied "${layout.name}"`);
  };
  var copyHex = function (key, value) {
    navigator.clipboard.writeText(value).then(function () {
      setCopiedKey(key);
      setTimeout(function () {
        return setCopiedKey(null);
      }, 1500);
    });
  };
  return <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Palette className="w-5 h-5" style={{
        color: G
      }} />
        <h3 className="text-lg font-black flex-1" style={{
        color: G,
        fontFamily: 'Barlow Condensed, sans-serif'
      }}>
          Channel Theme
        </h3>
      </div>

      {/* Live preview */}
      <MiniPreview colors={colors} />

      {/* Presets grid */}
      <div>
        <p className="text-[10px] text-white/40 uppercase font-bold mb-2" style={{
        fontFamily: 'Barlow Condensed, sans-serif'
      }}>Presets</p>
        <div className="grid grid-cols-4 gap-1.5">
          {PRESETS.map(function (preset, idx) {
          return <motion.button key={preset.name} onClick={function () {
            setSelectedPreset(idx);
            setColors(preset.colors);
            try {
              localStorage.setItem('overlay_preset_idx', String(idx));
              localStorage.setItem('overlay_theme_colors', JSON.stringify(preset.colors));
            } catch {}
          }} whileHover={{
            scale: 1.04
          }} className="p-2 rounded-lg transition-all text-left" style={{
            background: 'rgba(255,255,255,0.03)',
            border: selectedPreset === idx ? `2px solid ${preset.colors.primary}` : `1px solid ${BORDER}`
          }}>
              <div className="flex gap-0.5 mb-1">
                {[preset.colors.primary, preset.colors.secondary, preset.colors.accent, preset.colors.bg].map(function (c, i) {
                return <div key={i} className="flex-1 h-2 rounded-sm" style={{
                  background: c,
                  border: i === 3 ? '1px solid rgba(255,255,255,0.1)' : 'none'
                }} />;
              })}
              </div>
              <p className="text-[9px] font-bold text-white/70 leading-tight truncate">{preset.name}</p>
            </motion.button>;
        })}
        </div>
      </div>

      {/* Color customization */}
      <div className="space-y-2">
        <p className="text-[10px] text-white/40 uppercase font-bold" style={{
        fontFamily: 'Barlow Condensed, sans-serif'
      }}>Customize</p>
        {COLOR_SLOTS.map(function ({
        key,
        label
      }) {
        return <div key={key} className="flex items-center gap-3">
            <label className="text-[11px] font-bold text-white/50 uppercase w-20 shrink-0">{label}</label>
            <input type="color" value={colors[key]} onChange={function (e) {
            return setColors(function (prev) {
              var n = {
                ...prev,
                [key]: e.target.value
              };
              try {
                localStorage.setItem('overlay_theme_colors', JSON.stringify(n));
              } catch {}
              return n;
            });
          }} className="w-8 h-8 rounded cursor-pointer border-0 bg-transparent" style={{
            padding: 0
          }} />
            <span className="flex-1 font-mono text-xs px-2 py-1 rounded" style={{
            background: 'rgba(255,255,255,0.04)',
            color: colors[key],
            border: `1px solid ${colors[key]}30`
          }}>
              {colors[key].toUpperCase()}
            </span>
            <button onClick={function () {
            return copyHex(key, colors[key]);
          }} className="w-6 h-6 flex items-center justify-center rounded transition-all hover:bg-white/10" style={{
            color: copiedKey === key ? '#00FF88' : 'rgba(255,255,255,0.3)'
          }} title="Copy hex">
              {copiedKey === key ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            </button>
          </div>;
      })}
      </div>

      {/* Theme name + save */}
      <div className="flex gap-2">
        <input value={themeName} onChange={function (e) {
        return setThemeName(e.target.value);
      }} placeholder={`${PRESETS[selectedPreset] && PRESETS[selectedPreset].name || 'Custom'} theme…`} style={{
        flex: 1,
        padding: '6px 12px',
        background: 'rgba(3,3,10,0.85)',
        border: '1px solid rgba(255,255,255,0.15)',
        borderRadius: 8,
        color: '#fff',
        fontSize: 12,
        outline: 'none'
      }} />
        <motion.button whileHover={{
        scale: 1.02
      }} onClick={function () {
        return saveThemeMutation.mutate();
      }} disabled={saveThemeMutation.isPending} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold text-sm transition-all disabled:opacity-50" style={{
        background: G,
        color: '#000'
      }}>
          <Save className="w-3.5 h-3.5" /> Save
        </motion.button>
      </div>

      {/* Saved layouts */}
      <AnimatePresence>
        {layouts.length > 0 && <motion.div initial={{
        opacity: 0
      }} animate={{
        opacity: 1
      }} className="pt-2 border-t space-y-1.5" style={{
        borderColor: BORDER
      }}>
            <p className="text-[10px] font-bold text-white/40 uppercase" style={{
          fontFamily: 'Barlow Condensed, sans-serif'
        }}>
              Saved Themes ({layouts.length})
            </p>
            {layouts.slice(0, 5).map(function (layout) {
          return <motion.div key={layout.id} className="flex items-center gap-2 p-2 rounded-lg" style={{
            background: 'rgba(255,255,255,0.03)',
            border: `1px solid ${BORDER}`
          }}>
                {/* Color swatch */}
                <div className="flex gap-0.5 shrink-0">
                  {(layout.elements && layout.elements[0] && layout.elements[0].data ? [layout.elements[0].data.primary, layout.elements[0].data.secondary, layout.elements[0].data.accent] : [G, '#FF8C00', '#FFB800']).map(function (c, i) {
                return <div key={i} className="w-3 h-3 rounded-sm" style={{
                  background: c
                }} />;
              })}
                </div>
                <span className="flex-1 text-xs text-white/70 truncate">{layout.name}</span>
                <button onClick={function () {
              return applyLayout(layout);
            }} className="text-[10px] font-bold px-2 py-0.5 rounded transition-all hover:opacity-80" style={{
              background: `${G}18`,
              color: G,
              border: `1px solid ${G}30`
            }}>
                  Apply
                </button>
                <button onClick={function () {
              return deleteMutation.mutate(layout.id);
            }} className="text-white/20 hover:text-[#FF2040] transition-colors" disabled={deleteMutation.isPending}>
                  <Trash2 className="w-3 h-3" />
                </button>
              </motion.div>;
        })}
          </motion.div>}
      </AnimatePresence>
    </div>;
}