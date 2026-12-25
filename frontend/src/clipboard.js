// Copy and paste that works on phones.
// copyText: the clipboard API first; where a phone or the store app refuses
// it, a hidden text box selected the iOS way and execCommand('copy').
// readText: the clipboard API (iOS shows its own "Paste" bubble to tap).
// cleanKey: a pasted key loses spaces, line breaks and invisible characters
// that notes apps and messages add; stream keys never contain them.

export function cleanKey(s) {
  return String(s == null ? '' : s).replace(/[\s\u200B-\u200D\u2060\uFEFF]+/g, '');
}

function legacyCopy(text) {
  var ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.top = '0';
  ta.style.left = '0';
  ta.style.opacity = '0';
  ta.style.fontSize = '16px'; // stops iOS zooming in
  document.body.appendChild(ta);
  var ok = false;
  try {
    var range = document.createRange();
    range.selectNodeContents(ta);
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    ta.setSelectionRange(0, text.length);
    ok = document.execCommand('copy');
    sel.removeAllRanges();
  } catch (e) { ok = false; }
  document.body.removeChild(ta);
  return ok;
}

// Resolves true when copied, false when the phone refused both ways.
export function copyText(text) {
  var t = String(text || '');
  if (!t) return Promise.resolve(false);
  if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext !== false) {
    return navigator.clipboard.writeText(t).then(function() { return true; }, function() { return legacyCopy(t); });
  }
  return Promise.resolve(legacyCopy(t));
}

// Resolves the clipboard text, or null when this browser won't hand it over
// (then the person long-presses the box and taps Paste).
export function readText() {
  if (!navigator.clipboard || !navigator.clipboard.readText) return Promise.resolve(null);
  return navigator.clipboard.readText().then(function(t) { return typeof t === 'string' ? t : null; }, function() { return null; });
}
