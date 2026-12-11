// The printable QR: a framed card with the host's avatar and room name, so a
// code on a poster or post reads as SeeWhy LIVE's, not a bare square.
// Drawn on a canvas from the page's own QR canvas (nothing leaves the browser).
import { initials } from '@/lib/watchLink';

var W = 1200;
var H = 1560;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Shrink the font until the text fits maxW.
function fitText(ctx, text, weight, size, family, maxW) {
  var s = size;
  do { ctx.font = weight + ' ' + s + 'px ' + family; s -= 4; } while (ctx.measureText(text).width > maxW && s > 24);
  return text;
}

export function drawBrandedQr(canvas, qrCanvas, o) {
  o = o || {};
  canvas.width = W;
  canvas.height = H;
  var ctx = canvas.getContext('2d');
  var sans = 'Syne, "Barlow Condensed", system-ui, sans-serif';

  // Card
  var g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#1A0F1C');
  g.addColorStop(1, '#07050A');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#d4af37';
  ctx.lineWidth = 6;
  roundRect(ctx, 24, 24, W - 48, H - 48, 40);
  ctx.stroke();

  // Avatar: the host's emoji or initials on a tinted tile (DESIGN_SPEC.md: assets).
  var cx = W / 2;
  var cy = 170;
  ctx.fillStyle = 'rgba(255,45,120,0.22)';
  ctx.beginPath(); ctx.arc(cx, cy, 78, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#d4af37'; ctx.lineWidth = 6; ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 64px ' + sans;
  ctx.fillText(o.emoji || initials(o.hostName || o.roomName), cx, cy + 4);

  // Room name
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff';
  fitText(ctx, o.roomName || 'Live on SeeWhy LIVE', '800', 76, sans, W - 160);
  ctx.fillText(o.roomName || 'Live on SeeWhy LIVE', cx, 350);
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '700 38px "Barlow Condensed", system-ui, sans-serif';
  ctx.fillText('SCAN TO WATCH LIVE', cx, 412);

  // QR on white (dark on light scans best)
  var qs = 860;
  var qx = (W - qs) / 2;
  var qy = 470;
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, qx - 30, qy - 30, qs + 60, qs + 60, 36);
  ctx.fill();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qrCanvas, qx, qy, qs, qs);

  // Footer
  ctx.fillStyle = '#d4af37';
  ctx.font = '800 44px ' + sans;
  ctx.fillText('SEEWHY LIVE', cx, H - 130);
  if (o.note) {
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '600 32px "Barlow Condensed", system-ui, sans-serif';
    ctx.fillText(o.note, cx, H - 80);
  }
  return canvas;
}

export var BRANDED_QR_SIZE = { w: W, h: H };
