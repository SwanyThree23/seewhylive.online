/* Touch gesture rules for phones, with no React or DOM, so they are tested
   from server/test/gestures.test.js.
   - Swiping left/right on a tool page moves to the next/previous tool in the
     same section (the pills under the section bar).
   - The mini audio player is dismissed with a downward flick. */

export var SWIPE_MIN_PX = 70;        // horizontal travel needed
export var SWIPE_MAX_MS = 700;       // slower than this is a drag, not a swipe
export var SWIPE_SLOPE = 0.6;        // |dy| must stay under this share of |dx|
export var EDGE_PX = 24;             // ignore starts at the screen edges (OS back gestures)

/* g: { dx, dy, ms, startX, width }. Returns 1 (next), -1 (previous) or 0. */
export function swipeDirection(g) {
  if (!g) return 0;
  var dx = Number(g.dx) || 0, dy = Number(g.dy) || 0, ms = Number(g.ms) || 0;
  if (g.width && (g.startX < EDGE_PX || g.startX > g.width - EDGE_PX)) return 0;
  if (Math.abs(dx) < SWIPE_MIN_PX || ms > SWIPE_MAX_MS) return 0;
  if (Math.abs(dy) > Math.abs(dx) * SWIPE_SLOPE) return 0;
  return dx < 0 ? 1 : -1;
}

/* The tool next to `current` in `tabs` ([{ id }]), or null at either end. */
export function neighborTab(tabs, current, dir) {
  var ids = (tabs || []).map(function (t) { return t.id; });
  var i = ids.indexOf(current);
  if (i === -1 || !dir) return null;
  var j = i + dir;
  return j >= 0 && j < ids.length ? ids[j] : null;
}

/* Mini player: dismiss on a downward flick or a long drag down. */
export var DISMISS_PX = 60;
export var DISMISS_VELOCITY = 0.5;   // px per ms
export function shouldDismiss(dy, ms) {
  var d = Number(dy) || 0;
  if (d <= 0) return false;
  if (d >= DISMISS_PX) return true;
  return d >= 20 && ms > 0 && d / ms >= DISMISS_VELOCITY;
}

/* How far the card follows the finger: freely down, barely up. */
export function dragOffset(dy) {
  var d = Number(dy) || 0;
  return d >= 0 ? d : Math.max(-12, d / 4);
}
