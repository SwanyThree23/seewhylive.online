// The one picture of where a fan's money goes (docs/DESIGN_SPEC.md, "The hook").
// It shows the same way on every screen where a fan pays a creator: a thin
// bar, 90% gold for the creator and 10% muted for the platform, with the
// amounts underneath when a price is known. Platform-only sales don't render it.

const GOLD = '#FFB800';
const MUTED = '#3E4368';

function money(cents) {
  return '$' + (cents / 100).toFixed(2);
}

// creatorCents/platformCents: show recorded amounts (e.g. a stream's totals)
// instead of computing 90% of amount.
export default function SplitBar({ amount, creatorName, trust = 'Secure card checkout by Stripe', style, creatorCents: recCreator, platformCents: recPlatform }) {
  const recorded = typeof recCreator === 'number' && typeof recPlatform === 'number' && recCreator + recPlatform > 0;
  const has = recorded || (typeof amount === 'number' && amount > 0);
  // Whole cents, the same rounding the server uses (server/routes/tips.js).
  const cents = recorded ? recCreator + recPlatform : has ? Math.round(amount * 100) : 0;
  const creatorCents = recorded ? recCreator : Math.floor(cents * 0.9);
  const who = creatorName ? creatorName : 'the creator';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, ...style }} aria-label={'90% to ' + who + ', 10% platform'}>
      <div style={{ display: 'flex', height: 4, borderRadius: 2, overflow: 'hidden', background: MUTED }}>
        <div style={{ width: '90%', background: GOLD }} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, lineHeight: 1.3 }}>
        <span style={{ color: GOLD, fontWeight: 600 }}>
          {has ? money(creatorCents) + ' to ' + who : '90% to ' + who}
        </span>
        <span style={{ color: '#A2A6CC' }}>{has ? money(cents - creatorCents) + ' platform' : '10% platform'}</span>
      </div>
      {trust && <span style={{ fontSize: 10, color: '#646A96' }}>{trust}</span>}
    </div>
  );
}
