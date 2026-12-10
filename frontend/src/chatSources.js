// Where a chat message came from (unified chat, server/lib/chatBridge.js).
// Shared by the room chat and the OBS overlay page.
var SOURCES = {
  seewhy:   { label: 'SEEWHY',   color: 'var(--gold-ink)' },
  twitch:   { label: 'TWITCH',   color: '#9146FF' },
  youtube:  { label: 'YOUTUBE',  color: '#FF0033' },
  kick:     { label: 'KICK',     color: '#53FC18' },
  tiktok:   { label: 'TIKTOK',   color: '#25F4EE' },
  facebook: { label: 'FACEBOOK', color: '#1877F2' },
  instagram:{ label: 'INSTAGRAM',color: '#E1306C' },
  x:        { label: 'X',        color: '#E7E9EA' },
  chatter:  { label: 'CHATTER',  color: '#00D4B8' }
};

export function sourceInfo(source) {
  var s = String(source || 'seewhy').toLowerCase();
  return SOURCES[s] || { label: s.toUpperCase().slice(0, 12), color: 'var(--muted)' };
}

var KIND_ICONS = { tip: '💸', gift: '🎁', sub: '⭐', raid: '🚀', follow: '➕' };
export function kindIcon(kind) { return KIND_ICONS[kind] || '💬'; }

// "500 BITS", "$5.00", "12 VIEWERS", "€3.50"
export function amountText(amount, currency) {
  if (!amount) return '';
  var c = String(currency || '').toUpperCase();
  var sym = { USD: '$', EUR: '€', GBP: '£', JPY: '¥' }[c];
  if (sym) return sym + Number(amount).toFixed(c === 'JPY' ? 0 : 2);
  if (c === 'BITS' || c === 'VIEWERS') return Number(amount) + ' ' + c;
  return Number(amount) + (c ? ' ' + c : '');
}
