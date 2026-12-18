// Producer mode: a teammate (editor or above in the room's workspace) runs the
// show with co-host controls but stays off camera and out of the viewers'
// guest list. Opened from Live Control with ?produce=1; kept for this tab only.
// The server decides: it grants it (join ack has producer: true) or it doesn't.

var KEY = 'sw_producer';

export function isOn() {
  try { return sessionStorage.getItem(KEY) === '1'; } catch (e) { return false; }
}
export function turnOn() { try { sessionStorage.setItem(KEY, '1'); } catch (e) {} }
export function turnOff() { try { sessionStorage.removeItem(KEY); } catch (e) {} }

// ?produce=1 on the page address turns it on (and is removed from the address).
export function fromUrl(loc, hist) {
  try {
    var u = new URL(loc.href);
    if (u.searchParams.get('produce') !== '1') return false;
    u.searchParams.delete('produce');
    if (hist && hist.replaceState) hist.replaceState(null, '', u.pathname + (u.search || '') + u.hash);
    turnOn();
    return true;
  } catch (e) { return false; }
}

// The role to claim in join-room for the role this tab is using.
export function claim(role) {
  return role === 'cohost' && isOn() ? 'producer' : role;
}
