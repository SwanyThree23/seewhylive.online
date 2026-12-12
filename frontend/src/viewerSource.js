// Where this viewer came from, for the host's broadcast analytics: a ?src= or
// utm_source tag on the link, "embed" inside another site's player, the site
// that linked here, or "direct". Worked out once, at page load, because the
// referrer is gone after in-app navigation. Only a short tag is sent.
var TAG_RE = /^[a-z0-9][a-z0-9.-]{0,39}$/;

export function viewerSource(href, referrer, inFrame) {
  var url;
  try { url = new URL(href); } catch (e) { return 'direct'; }
  var tag = (url.searchParams.get('src') || url.searchParams.get('utm_source') || '').trim().toLowerCase();
  if (TAG_RE.test(tag)) return tag;
  if (inFrame || /\/embed(\/|$)/.test(url.pathname)) return 'embed';
  try {
    var r = new URL(referrer);
    var host = r.hostname.toLowerCase().replace(/^www\./, '');
    if (host && host !== url.hostname.toLowerCase().replace(/^www\./, '') && TAG_RE.test(host)) return host;
  } catch (e) { /* no referrer */ }
  return 'direct';
}

var cached = null;
export function currentSource() {
  if (cached) return cached;
  var inFrame = false;
  try { inFrame = window.self !== window.top; } catch (e) { inFrame = true; }
  cached = typeof window === 'undefined' ? 'direct' : viewerSource(window.location.href, document.referrer, inFrame);
  return cached;
}

if (typeof window !== 'undefined') currentSource();
