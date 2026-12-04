import React, { useState } from 'react';
import { Palette, Type, Image as ImageIcon, Eye } from 'lucide-react';
import { MobileSelect } from '@/components/ui/MobileSelect';
export default function RoomBrandingEditor({
  roomData,
  onBrandingChange,
  isHost
}) {
  var [open, setOpen] = useState(false);
  var [branding, setBranding] = useState({
    overlayColor: roomData && roomData.overlay_color != null ? roomData.overlay_color : '#FF1564',
    accentColor: roomData && roomData.accent_color != null ? roomData.accent_color : '#FFB800',
    fontFamily: roomData && roomData.font_family != null ? roomData.font_family : 'Barlow Condensed',
    customTitle: roomData && roomData.custom_title != null ? roomData.custom_title : '',
    customSubtitle: roomData && roomData.custom_subtitle != null ? roomData.custom_subtitle : '',
    backgroundUrl: roomData && roomData.background_url != null ? roomData.background_url : '',
    overlayOpacity: roomData && roomData.overlay_opacity != null ? roomData.overlay_opacity : 0.7,
    showViewerCount: roomData && roomData.show_viewer_count != null ? roomData.show_viewer_count : true,
    showChatBadges: roomData && roomData.show_chat_badges != null ? roomData.show_chat_badges : true,
    lowerthirdsTemplate: roomData && roomData.lowerthirds_template != null ? roomData.lowerthirds_template : 'default'
  });
  var handleChange = function (key, value) {
    var updated = {
      ...branding,
      [key]: value
    };
    setBranding(updated);
  };
  var handleSave = function () {
    onBrandingChange && onBrandingChange(branding);
    setOpen(false);
  };
  if (!isHost) return null;
  return <>
      <button onClick={function () {
      return setOpen(true);
    }} style={{
      fontSize: 12,
      padding: '4px 8px',
      borderRadius: 6,
      border: '1px solid rgba(255,184,0,0.3)',
      background: 'transparent',
      color: '#FFB800',
      cursor: 'pointer',
      display: 'inline-flex',
      alignItems: 'center',
      gap: 4
    }}>
        <Palette className="w-3 h-3" />
        Customize Room
      </button>

      {open && <div style={{
      position: 'fixed',
      inset: 0,
      zIndex: 50,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'rgba(0,0,0,0.7)',
      padding: 16
    }} onClick={function (e) {
      return e.target === e.currentTarget && setOpen(false);
    }}>
          <div style={{
        background: '#03030A',
        border: '1px solid rgba(255,184,0,0.2)',
        borderRadius: 16,
        padding: 24,
        width: '100%',
        maxWidth: 640,
        maxHeight: '80vh',
        overflowY: 'auto'
      }} onClick={function (e) {
        return e.stopPropagation();
      }}>
            <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          marginBottom: 16
        }}>
              <Palette className="w-5 h-5" style={{
            color: '#FFB800'
          }} />
              <span style={{
            color: '#fff',
            fontWeight: 700,
            fontSize: 16
          }}>Brand Your Room</span>
            </div>

          <div className="space-y-4">
            {/* Color Customization */}
            <div className="bg-[#0F1428]/50 border border-[#FFB800]/15 rounded-lg p-4">
              <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
                <Palette className="w-4 h-4 text-[#FFB800]" />
                Color Scheme
              </h3>

              <div className="space-y-3">
                <div>
                  <label className="text-[10px] text-white/60 mb-1 block">Overlay Base Color</label>
                  <div className="flex gap-2 items-center">
                    <div className="w-10 h-10 rounded border border-[#FFB800]/30 cursor-pointer" style={{
                    background: branding.overlayColor
                  }} onClick={function () {
                    return document.getElementById('overlay-color').click();
                  }} />
                    <input id="overlay-color" type="color" value={branding.overlayColor} onChange={function (e) {
                    return handleChange('overlayColor', e.target.value);
                  }} className="hidden" />
                    <span className="text-xs text-white/50">{branding.overlayColor}</span>
                  </div>
                </div>

                <div>
                  <label className="text-[10px] text-white/60 mb-1 block">Accent Color (Buttons, Text)</label>
                  <div className="flex gap-2 items-center">
                    <div className="w-10 h-10 rounded border border-white/30 cursor-pointer" style={{
                    background: branding.accentColor
                  }} onClick={function () {
                    return document.getElementById('accent-color').click();
                  }} />
                    <input id="accent-color" type="color" value={branding.accentColor} onChange={function (e) {
                    return handleChange('accentColor', e.target.value);
                  }} className="hidden" />
                    <span className="text-xs text-white/50">{branding.accentColor}</span>
                  </div>
                </div>

                <div>
                  <label className="text-[10px] text-white/60 mb-1 block">Overlay Opacity</label>
                  <input type="range" min="0" max="1" step="0.1" value={branding.overlayOpacity} onChange={function (e) {
                  return handleChange('overlayOpacity', parseFloat(e.target.value));
                }} className="w-full" />
                  <span className="text-xs text-white/40">{Math.round(branding.overlayOpacity * 100)}%</span>
                </div>
              </div>
            </div>

            {/* Typography */}
            <div className="bg-[#0F1428]/50 border border-[#FFB800]/15 rounded-lg p-4">
              <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
                <Type className="w-4 h-4 text-[#FFB800]" />
                Typography & Text
              </h3>

              <div className="space-y-3">
                <div>
                  <label className="text-[10px] text-white/60 mb-1 block">Font Family</label>
                  <MobileSelect value={branding.fontFamily} onChange={function (v) {
                  return handleChange('fontFamily', v);
                }} options={[{
                  value: 'Barlow Condensed',
                  label: 'Barlow Condensed'
                }, {
                  value: 'Orbitron',
                  label: 'Orbitron'
                }, {
                  value: 'Rajdhani',
                  label: 'Rajdhani'
                }, {
                  value: 'Share Tech Mono',
                  label: 'Share Tech Mono'
                }]} placeholder="Select font" />
                </div>

                <div>
                  <label className="text-[10px] text-white/60 mb-1 block">Custom Title</label>
                  <input value={branding.customTitle} onChange={function (e) {
                  return handleChange('customTitle', e.target.value);
                }} placeholder="Stream title override" style={{
                  width: '100%',
                  padding: '10px 14px',
                  background: 'rgba(3,3,10,0.85)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: 8,
                  color: '#fff',
                  fontSize: 13,
                  outline: 'none',
                  boxSizing: 'border-box',
                  fontFamily: 'Barlow Condensed, sans-serif'
                }} />
                </div>

                <div>
                  <label className="text-[10px] text-white/60 mb-1 block">Custom Subtitle</label>
                  <input value={branding.customSubtitle} onChange={function (e) {
                  return handleChange('customSubtitle', e.target.value);
                }} placeholder="Tagline or description" style={{
                  width: '100%',
                  padding: '10px 14px',
                  background: 'rgba(3,3,10,0.85)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: 8,
                  color: '#fff',
                  fontSize: 13,
                  outline: 'none',
                  boxSizing: 'border-box',
                  fontFamily: 'Barlow Condensed, sans-serif'
                }} />
                </div>
              </div>
            </div>

            {/* Visual Elements */}
            <div className="bg-[#0F1428]/50 border border-[#FFB800]/15 rounded-lg p-4">
              <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-[#FFB800]" />
                Visual Elements
              </h3>

              <div className="space-y-3">
                <div>
                  <label className="text-[10px] text-white/60 mb-1 block">Background Image URL</label>
                  <input value={branding.backgroundUrl} onChange={function (e) {
                  return handleChange('backgroundUrl', e.target.value);
                }} placeholder="https://..." style={{
                  width: '100%',
                  padding: '10px 14px',
                  background: 'rgba(3,3,10,0.85)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: 8,
                  color: '#fff',
                  fontSize: 13,
                  outline: 'none',
                  boxSizing: 'border-box',
                  fontFamily: 'Barlow Condensed, sans-serif'
                }} />
                </div>

                <div>
                  <label className="text-[10px] text-white/60 mb-1 block">Lower-Thirds Template</label>
                  <MobileSelect value={branding.lowerthirdsTemplate} onChange={function (v) {
                  return handleChange('lowerthirdsTemplate', v);
                }} options={[{
                  value: 'default',
                  label: 'Default'
                }, {
                  value: 'minimal',
                  label: 'Minimal'
                }, {
                  value: 'elegant',
                  label: 'Elegant'
                }, {
                  value: 'neon',
                  label: 'Neon'
                }]} placeholder="Select template" />
                </div>

                <div className="flex gap-3">
                  <label className="flex items-center gap-2 cursor-pointer text-xs text-white/70">
                    <input type="checkbox" checked={branding.showViewerCount} onChange={function (e) {
                    return handleChange('showViewerCount', e.target.checked);
                  }} className="w-3 h-3" />
                    Show Viewer Count
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-xs text-white/70">
                    <input type="checkbox" checked={branding.showChatBadges} onChange={function (e) {
                    return handleChange('showChatBadges', e.target.checked);
                  }} className="w-3 h-3" />
                    Show Chat Badges
                  </label>
                </div>
              </div>
            </div>

            {/* Preview */}
            <div className="rounded-lg p-4 border border-[#FFB800]/30 min-h-24" style={{
            background: `rgba(${parseInt(branding.overlayColor.slice(1, 3), 16)}, ${parseInt(branding.overlayColor.slice(3, 5), 16)}, ${parseInt(branding.overlayColor.slice(5, 7), 16)}, ${branding.overlayOpacity})`
          }}>
              <p className="text-xs text-white/60 flex items-center gap-1 mb-2">
                <Eye className="w-3 h-3" /> Preview
              </p>
              <p className="font-bold text-white" style={{
              fontFamily: branding.fontFamily
            }}>
                {branding.customTitle || 'Your Stream Title'}
              </p>
              <p className="text-xs text-white/70" style={{
              fontFamily: branding.fontFamily
            }}>
                {branding.customSubtitle || 'Stream description'}
              </p>
              {branding.showViewerCount && <p className="text-[10px] text-white/50 mt-2">👥 1,234 viewers</p>}
            </div>
          </div>

          <div className="flex gap-2 pt-3">
            <button onClick={function () {
            return setOpen(false);
          }} style={{
            flex: 1,
            padding: '10px 14px',
            borderRadius: 8,
            border: '1px solid rgba(255,255,255,0.2)',
            background: 'transparent',
            color: '#fff',
            cursor: 'pointer',
            fontSize: 13
          }}>
              Cancel
            </button>
            <button onClick={handleSave} style={{
            flex: 1,
            padding: '10px 14px',
            borderRadius: 8,
            border: 'none',
            background: '#FFB800',
            color: '#000',
            fontWeight: 700,
            cursor: 'pointer',
            fontSize: 13
          }}>
              Save Branding
            </button>
          </div>
          </div>
        </div>}
    </>;
}