// WebView / native bridge utilities for Android WebView and iOS WKWebView.
// Safe to call in any browser — all APIs check for existence before use.

function _ua() {
  return (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : '';
}

// True when running inside an Android WebView (matches TWA and custom wrapper)
function isAndroidWebView() {
  var ua = _ua();
  return /wv/.test(ua) && /Android/.test(ua);
}

// True when running inside iOS WKWebView (SFSafariViewController also matches)
function isIOSWebView() {
  var ua = _ua();
  if (!/iPhone|iPad|iPod/.test(ua)) return false;
  // WKWebView omits "Safari" token; Safari itself includes it
  return !/Safari\//.test(ua);
}

// True in any native wrapper
function isWebView() {
  return isAndroidWebView() || isIOSWebView();
}

// Detect Android via UA (works in both WebView and mobile browser)
function isAndroid() {
  return /Android/.test(_ua());
}

// Detect iOS via UA
function isIOS() {
  return /iPhone|iPad|iPod/.test(_ua());
}

// Post a typed message to the native host.
// Android: window.SeeWhyBridge.postMessage(type, JSON.stringify(data))
// iOS:     window.webkit.messageHandlers.SeeWhyBridge.postMessage({type, data})
// Falls back silently when no bridge is present.
function postNativeMessage(type, data) {
  try {
    var payload = { type: type, data: (data || {}) };
    if (typeof window !== 'undefined') {
      var wb = window.SeeWhyBridge;
      if (wb && typeof wb.postMessage === 'function') {
        wb.postMessage(type, JSON.stringify(data || {}));
        return true;
      }
      var wk = window.webkit;
      if (wk && wk.messageHandlers && wk.messageHandlers.SeeWhyBridge) {
        wk.messageHandlers.SeeWhyBridge.postMessage(payload);
        return true;
      }
    }
  } catch (_) {}
  return false;
}

// Open a URL: in a WebView, ask the native host to handle it (avoids blank tabs).
// Falls back to window.open outside WebView.
function openURL(url) {
  if (isWebView()) {
    postNativeMessage('open_url', { url: url });
  } else {
    try { window.open(url, '_blank', 'noopener'); } catch (_) {}
  }
}

// Tell the native shell the app is ready (triggers splash-screen dismissal on Android/iOS).
function notifyReady() {
  postNativeMessage('app_ready', { ts: Date.now() });
}

// Tell the native shell the user signed in (passes userId for push-notification registration).
function notifySignedIn(userId, role) {
  postNativeMessage('signed_in', { userId: userId, role: role });
}

// Tell the native shell the user signed out.
function notifySignedOut() {
  postNativeMessage('signed_out', {});
}

// Request camera/mic permission through native bridge on Android 6+.
// Returns true if the bridge handled it; false if the web API should be used.
function requestNativePermission(permission) {
  return postNativeMessage('request_permission', { permission: permission });
}

export {
  isAndroidWebView,
  isIOSWebView,
  isWebView,
  isAndroid,
  isIOS,
  postNativeMessage,
  openURL,
  notifyReady,
  notifySignedIn,
  notifySignedOut,
  requestNativePermission,
};
