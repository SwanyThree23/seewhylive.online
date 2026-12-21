import React, { useState } from 'react';
import AppSelect from '@/components/ui/AppSelect';

export default function AdvancedEncoderSettings({ onChange }) {
  var [codec, setCodec] = useState('h264');
  var [profile, setProfile] = useState('high');
  var [keyframeInterval, setKeyframeInterval] = useState(2);

  var notify = function(updates) {
    if (onChange) onChange(Object.assign({ codec, profile, keyframeInterval }, updates));
  };

  return (
    <div className="space-y-3">
      <div>
        <label style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)', fontFamily: 'Barlow Condensed, sans-serif', display: 'block', marginBottom: 4 }}>
          Video Codec
        </label>
        <AppSelect
          value={codec}
          onChange={function(e) { setCodec(e.target.value); notify({ codec: e.target.value }); }}
          style={{ width: '100%', background: 'rgba(3,3,10,0.85)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 6, color: '#fff', padding: '6px 10px', fontSize: 12, fontFamily: 'Barlow Condensed, sans-serif' }}
        >
          <option value="h264">H.264 (AVC)</option>
          <option value="h265">H.265 (HEVC)</option>
          <option value="av1">AV1</option>
        </AppSelect>
      </div>

      <div>
        <label style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)', fontFamily: 'Barlow Condensed, sans-serif', display: 'block', marginBottom: 4 }}>
          Encoder Profile
        </label>
        <AppSelect
          value={profile}
          onChange={function(e) { setProfile(e.target.value); notify({ profile: e.target.value }); }}
          style={{ width: '100%', background: 'rgba(3,3,10,0.85)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 6, color: '#fff', padding: '6px 10px', fontSize: 12, fontFamily: 'Barlow Condensed, sans-serif' }}
        >
          <option value="baseline">Baseline</option>
          <option value="main">Main</option>
          <option value="high">High</option>
        </AppSelect>
      </div>

      <div>
        <label style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)', fontFamily: 'Barlow Condensed, sans-serif', display: 'block', marginBottom: 4 }}>
          Keyframe Interval (sec)
        </label>
        <input
          type="number"
          min="1"
          max="10"
          value={keyframeInterval}
          onChange={function(e) { setKeyframeInterval(Number(e.target.value)); notify({ keyframeInterval: Number(e.target.value) }); }}
          style={{ width: '100%', background: 'rgba(3,3,10,0.85)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 6, color: '#fff', padding: '6px 10px', fontSize: 12, fontFamily: 'Barlow Condensed, sans-serif' }}
        />
      </div>
    </div>
  );
}
