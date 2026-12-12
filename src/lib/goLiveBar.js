// The phone-width sticky bar in the Go Live studio: one primary action that
// is always reachable, whatever the creator has scrolled to.
export var PHONE_QUERY = '(max-width: 640px)';

// s: { phase, allChecked, done, total, wizardStep }
// Returns { label, sub, action: 'go'|'step'|'end'|null, tone: 'primary'|'muted'|'live' }.
export function goLiveBarState(s) {
  var phase = s && s.phase;
  if (phase === 'countdown') return { label: 'Going live…', sub: '', action: null, tone: 'muted' };
  if (phase === 'live') return { label: 'End stream', sub: "You're live", action: 'end', tone: 'live' };
  if (phase === 'ended') return null;
  if (s.allChecked) return { label: 'Go live', sub: 'All checks done', action: 'go', tone: 'primary' };
  var step = s.wizardStep || 1;
  return {
    label: step < 3 ? 'Next step' : 'Finish checks',
    sub: (s.done || 0) + ' of ' + (s.total || 0) + ' checks done',
    action: 'step',
    tone: 'muted'
  };
}
