'use strict';
// The public 🎵 release page (/l/<slug>): cover, title, one button per
// service. Plain HTML from the server so it loads fast from an ad and shows
// a proper preview when shared. Buttons go through /l/<slug>/go/<service>,
// which counts the tap and forwards. With a Meta Pixel id the page also
// tells Meta about the view and each tap (custom event "StreamingClick").

var ICON = { spotify: '🟢', apple: '🍎', youtube_music: '🔴', youtube: '▶️', soundcloud: '🟠', tidal: '⚫', amazon: '🔵', deezer: '🟣', bandcamp: '🔷', audiomack: '🟡', seewhy: '📺' };
var ORDER = ['spotify', 'apple', 'youtube_music', 'youtube', 'amazon', 'tidal', 'deezer', 'soundcloud', 'bandcamp', 'audiomack', 'seewhy'];

function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function(c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

// page: from releaseLinks; o: { services (id → label), src: { source, campaign }, nonce, origin }
function render(page, o) {
  var labels = o.services || {};
  var q = [];
  if (o.src && o.src.source) q.push('s=' + encodeURIComponent(o.src.source));
  if (o.src && o.src.campaign) q.push('c=' + encodeURIComponent(o.src.campaign));
  var qs = q.length ? '?' + q.join('&') : '';
  var buttons = ORDER.filter(function(k) { return page.links[k]; }).map(function(k) {
    return '<a class="b" data-s="' + esc(k) + '" href="' + (o.base || '/l/') + esc(page.slug) + '/go/' + esc(k) + qs + '" rel="nofollow noopener">' +
      '<span class="i" aria-hidden="true">' + (ICON[k] || '🎵') + '</span><span class="n">' + esc(labels[k] || k) + '</span><span class="p">Play</span></a>';
  }).join('');
  var title = page.title + (page.artist ? ' · ' + page.artist : '');
  var url = (o.origin || '') + '/l/' + page.slug;
  var pixel = page.pixelId ? (
    '<script nonce="' + esc(o.nonce) + '">!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};' +
    'if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version="2.0";n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}' +
    '(window,document,"script","https://connect.facebook.net/en_US/fbevents.js");fbq("init","' + esc(page.pixelId) + '");fbq("track","PageView");fbq("track","ViewContent");</script>'
  ) : '';
  var tapScript = '<script nonce="' + esc(o.nonce) + '">document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest("a.b");if(!a||!window.fbq)return;' +
    'e.preventDefault();try{fbq("trackCustom","StreamingClick",{platform:a.getAttribute("data-s")})}catch(x){}setTimeout(function(){location.href=a.href},250)});</script>';
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + esc(title) + '</title>' +
    '<meta name="description" content="' + esc('Listen to ' + title + ' on your favourite app') + '">' +
    '<meta property="og:title" content="' + esc(title) + '"><meta property="og:type" content="music.song"><meta property="og:url" content="' + esc(url) + '">' +
    (page.cover ? '<meta property="og:image" content="' + esc(page.cover) + '"><meta name="twitter:card" content="summary_large_image">' : '<meta name="twitter:card" content="summary">') +
    '<style nonce="' + esc(o.nonce) + '">*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#111;color:#fff;min-height:100vh;display:flex;justify-content:center}' +
    '.w{width:100%;max-width:440px;padding:28px 18px 40px;display:flex;flex-direction:column;gap:14px}nav{display:flex;flex-direction:column;gap:10px}' +
    '.c{width:100%;aspect-ratio:1;border-radius:14px;object-fit:cover;background:#222;box-shadow:0 12px 40px rgba(0,0,0,.5)}' +
    'h1{font-size:24px;margin:6px 0 0;line-height:1.2}.a{opacity:.7;margin:0;font-size:16px}' +
    '.b{display:flex;align-items:center;gap:12px;min-height:56px;padding:0 16px;border-radius:12px;background:#fff;color:#111;text-decoration:none;font-weight:600;font-size:17px}' +
    '.b:active{transform:scale(.98)}.i{font-size:20px}.n{flex:1}.p{font-size:13px;border:1.5px solid #111;border-radius:999px;padding:4px 12px}' +
    '.f{opacity:.5;font-size:12px;text-align:center;margin-top:10px;line-height:1.5}.f a{color:inherit}</style>' +
    '</head><body><main class="w">' +
    (page.cover ? '<img class="c" src="' + esc(page.cover) + '" alt="' + esc(page.title + ' cover') + '" referrerpolicy="no-referrer">' : '') +
    '<h1>' + esc(page.title) + '</h1>' + (page.artist ? '<p class="a">' + esc(page.artist) + '</p>' : '') +
    '<nav aria-label="Listen on">' + buttons + '</nav>' +
    '<p class="f">Choose an app to listen.' + (page.pixelId ? ' This page uses Meta Pixel to measure the artist\u2019s ads.' : '') + '<br>Made with <a href="' + esc(o.origin || '/') + '">SeeWhy LIVE</a></p>' +
    '</main>' + pixel + tapScript + '</body></html>';
}

function csp(nonce, pixel) {
  return "default-src 'none'; img-src https: data:" + (pixel ? ' https://www.facebook.com' : '') + "; style-src 'nonce-" + nonce + "'; " +
    "script-src 'nonce-" + nonce + "'" + (pixel ? ' https://connect.facebook.net' : '') + '; ' +
    'connect-src ' + (pixel ? 'https://www.facebook.com https://connect.facebook.net' : "'none'") + "; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
}

module.exports = { render: render, csp: csp, esc: esc };
