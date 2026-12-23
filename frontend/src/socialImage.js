// Pictures for social posts: redrawn on a canvas as a JPEG (which also drops
// the photo's EXIF, location included), longest side at most 2000 px, and
// made smaller until it fits Bluesky's 1 MB limit.
export var MAX_BYTES = 950 * 1000;

function bytesOf(dataUrl) { return Math.floor((dataUrl.length - dataUrl.indexOf(',') - 1) * 3 / 4); }

export function shrinkToJpeg(file) {
  return new Promise(function (resolve, reject) {
    if (!file || !/^image\//.test(file.type || '')) return reject(new Error('Pick a picture file.'));
    if (file.size > 25 * 1024 * 1024) return reject(new Error('That picture is too big.'));
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      URL.revokeObjectURL(url);
      var side = 2000, q = 0.86, out = '';
      for (var i = 0; i < 8; i++) {
        var k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * k));
        c.height = Math.max(1, Math.round(img.naturalHeight * k));
        var g = c.getContext('2d');
        g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);   // transparent PNGs get a white background
        g.drawImage(img, 0, 0, c.width, c.height);
        out = c.toDataURL('image/jpeg', q);
        if (bytesOf(out) <= MAX_BYTES) return resolve({ dataUrl: out, bytes: bytesOf(out), width: c.width, height: c.height });
        if (q > 0.6) q -= 0.12; else side = Math.round(side * 0.75);
      }
      reject(new Error('Couldn\u2019t make that picture small enough. Try another.'));
    };
    img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('That picture couldn\u2019t be read.')); };
    img.src = url;
  });
}
