import { useState } from 'react';

var KEY = 'swlive_voice_settings';
var DEFAULTS = { enabled: true, autoSpeak: true, voice: '', volume: 0.8, speed: 1.0 };

export function useVoiceSettings() {
  var [settings, setSettings] = useState(() => {
    try {
      return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
    } catch {
      return { ...DEFAULTS };
    }
  });

  function update(key, val) {
    var next = { ...settings, [key]: val };
    setSettings(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
  }

  return { settings, update };
}

export function readVoiceSettings() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}
