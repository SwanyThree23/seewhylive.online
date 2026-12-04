// Web Push Notifications utility — subscribe/unsubscribe via /api/push/*

function _urlBase64ToUint8Array(base64String) {
  var padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  var base64  = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  var rawData = atob(base64);
  var out = new Uint8Array(rawData.length);
  for (var i = 0; i < rawData.length; ++i) out[i] = rawData.charCodeAt(i);
  return out;
}

function isPushSupported() {
  return !!(typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window);
}

function getPermissionState() {
  if (typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission; // 'default' | 'granted' | 'denied'
}

function getRegistration() {
  if (!('serviceWorker' in navigator)) return Promise.resolve(null);
  return navigator.serviceWorker.ready.then(function(reg) { return reg; }).catch(function() { return null; });
}

function isSubscribed() {
  return getRegistration().then(function(reg) {
    if (!reg) return false;
    return reg.pushManager.getSubscription().then(function(sub) { return !!sub; }).catch(function() { return false; });
  });
}

function subscribeToPush() {
  if (!isPushSupported()) return Promise.reject(new Error('Push not supported'));
  return fetch('/api/push/key', { credentials: 'include' })
    .then(function(r) { return r.json(); })
    .then(function(d) {
      if (!d || !d.publicKey) throw new Error('Push not configured');
      return Notification.requestPermission().then(function(perm) {
        if (perm !== 'granted') throw new Error('Permission denied');
        return getRegistration();
      }).then(function(reg) {
        if (!reg) throw new Error('No service worker');
        return reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: _urlBase64ToUint8Array(d.publicKey),
        });
      }).then(function(sub) {
        var payload = sub.toJSON ? sub.toJSON() : { endpoint: sub.endpoint, keys: { p256dh: sub.getKey ? btoa(String.fromCharCode.apply(null, new Uint8Array(sub.getKey('p256dh')))) : '', auth: sub.getKey ? btoa(String.fromCharCode.apply(null, new Uint8Array(sub.getKey('auth')))) : '' } };
        return fetch('/api/push/subscribe', {
          method:  'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body:    JSON.stringify({ subscription: payload }),
        }).then(function(r) { return r.json(); }).then(function() { return true; });
      });
    });
}

function unsubscribeFromPush() {
  return getRegistration().then(function(reg) {
    if (!reg) return false;
    return reg.pushManager.getSubscription().then(function(sub) {
      if (!sub) return false;
      return sub.unsubscribe().then(function() {
        return fetch('/api/push/subscription', { method: 'DELETE', credentials: 'include' }).catch(function() {});
      }).then(function() { return true; });
    });
  });
}

export {
  isPushSupported,
  getPermissionState,
  isSubscribed,
  subscribeToPush,
  unsubscribeFromPush,
};
