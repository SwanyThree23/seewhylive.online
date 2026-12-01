import { useState, useEffect } from 'react';

var KEY = 'seewhy_hero3d_enabled';
var EVENT = 'seewhy:hero3d';

function readPreference() {
  try {
    var stored = localStorage.getItem(KEY);
    return stored === null ? true : stored === '1';
  } catch (e) {
    return true;
  }
}

/**
 * Shared on/off preference for the 3D home scene.
 * Kept in localStorage so low-end devices can turn it off once and stay off,
 * and synced across components (Settings panel <-> Home feed) via a custom event.
 */
export default function useHero3D() {
  var state = useState(readPreference);
  var enabled = state[0];
  var setEnabled = state[1];

  useEffect(function() {
    function onLocal(e) {
      setEnabled(!!e.detail);
    }
    function onStorage(e) {
      if (e.key === KEY) setEnabled(e.newValue !== '0');
    }
    window.addEventListener(EVENT, onLocal);
    window.addEventListener('storage', onStorage);
    return function() {
      window.removeEventListener(EVENT, onLocal);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  function update(next) {
    setEnabled(next);
    try {
      localStorage.setItem(KEY, next ? '1' : '0');
    } catch (e) { /* private mode */ }
    try {
      window.dispatchEvent(new CustomEvent(EVENT, { detail: next }));
    } catch (e) { /* no CustomEvent */ }
  }

  return [enabled, update];
}