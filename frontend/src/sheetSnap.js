// The live room's phone sheet (RoomSheet.jsx): where a drag lands.
// Heights are fractions of the room's height.

export var SNAPS = [0.32, 0.55, 0.9];
export var PHONE_QUERY = '(max-width: 640px)';
var CLOSE_BELOW = 0.2;
var FLICK = 0.9; // fraction of the room per second

// frac: height when the finger lifts; velocity: + growing, - shrinking.
// -> a SNAPS value, or 0 to close.
export function snapFor(frac, velocity) {
  var v = Number(velocity) || 0;
  if (frac < CLOSE_BELOW || (v < -FLICK * 2 && frac < SNAPS[1])) return 0;
  if (v > FLICK) return SNAPS.find(function(s) { return s > frac + 0.02; }) || SNAPS[SNAPS.length - 1];
  if (v < -FLICK) {
    var lower = SNAPS.filter(function(s) { return s < frac - 0.02; });
    return lower.length ? lower[lower.length - 1] : 0;
  }
  return SNAPS.reduce(function(best, s) { return Math.abs(s - frac) < Math.abs(best - frac) ? s : best; }, SNAPS[0]);
}

export function clampFrac(f) { return Math.max(0.08, Math.min(0.94, f)); }
