'use strict';
// ✏️ Names for recordings ("Episode 12 with Gus"), used in the list and in
// download file names so editors get "Episode-12-with-Gus-Gus-Green-take1-0000.mkv"
// instead of an id.

var MAX = 80;

// Plain text, one line, 80 chars. '' means "no name" (clears it).
function cleanTitle(t) {
  return String(t == null ? '' : t).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX);
}

// Safe for a Content-Disposition file name: letters, digits, - and _ only.
function slug(s, max) {
  return String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, max || 60);
}

// File name base for one person's file: "<title>-<person>" or the old "<id>".
function fileBase(title, person, fallback) {
  var t = slug(title, 50), p = slug(person, 30);
  if (t) return p ? t + '-' + p : t;
  return slug(fallback, 80) || 'recording';
}

module.exports = { cleanTitle: cleanTitle, slug: slug, fileBase: fileBase, MAX: MAX };
