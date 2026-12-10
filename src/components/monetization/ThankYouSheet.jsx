// What a fan sees on returning from Stripe Checkout (docs/DESIGN_SPEC.md:
// "Return from checkout: unsure it worked → thanked, by the creator by name").
// It says the payment went through, what the fan got, and exactly how much
// reached the creator. No upsell, no countdown: one button closes it.
import { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Heart } from 'lucide-react';

const GOLD = '#FFB800';

function sentence(t) {
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}

function usd(cents) {
  return '$' + ((cents || 0) / 100).toFixed(2);
}

// The words for each kind of payment. Exported for tests.
export function thankYouCopy(r) {
  const who = (r.creatorName && String(r.creatorName).trim()) || 'the creator';
  const paid = usd(r.amountCents);
  const toCreator = r.creatorCents > 0 ? usd(r.creatorCents) : '';
  if (r.kind === 'subscription') {
    return {
      title: "You're subscribed to " + who,
      line: (r.label ? r.label + ' · ' : '') + paid + ' a month, by card.',
      split: toCreator ? sentence(who + ' gets ' + toCreator + ' of it every month.') : '',
      note: 'You can cancel any time from My Subscriptions.',
    };
  }
  if (r.kind === 'ppv') {
    return {
      title: "You're in" + (r.eventTitle ? ': ' + r.eventTitle : ''),
      line: 'Paid ' + paid + ' by card. Your access is saved.',
      split: toCreator ? 'The host gets ' + toCreator + '.' : '',
      note: '',
    };
  }
  if (r.kind === 'virtual_good') {
    return {
      title: (r.itemName || 'Your item') + ' is yours',
      line: 'Paid ' + paid + " by card. It's in your inventory now.",
      split: toCreator ? 'The host gets ' + toCreator + '.' : '',
      note: '',
    };
  }
  return {
    title: 'Thank you for supporting ' + who,
    line: 'Paid ' + paid + ' by card' + (r.kind === 'gift' && r.label ? ' for ' + r.label : '') + '.',
    split: toCreator ? sentence(who + ' gets ' + toCreator + ' of it.') : '',
    note: '',
  };
}

export default function ThankYouSheet({ result, onClose }) {
  const btn = useRef(null);
  useEffect(() => {
    if (!result) return undefined;
    if (btn.current) btn.current.focus();
    function onKey(e) { if (e.key === 'Escape') onClose(); }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [result, onClose]);

  const copy = result ? thankYouCopy(result) : null;
  return (
    <AnimatePresence>
      {copy && (
        <motion.div
          key="thanks"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onClick={onClose}
          style={{ position: 'fixed', inset: 0, zIndex: 900, background: 'rgba(5,5,12,0.6)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
        >
          <motion.div
            role="dialog" aria-modal="true" aria-labelledby="thanks-title" data-testid="thank-you"
            initial={{ y: 40 }} animate={{ y: 0 }} exit={{ y: 40 }}
            transition={{ type: 'spring', damping: 26, stiffness: 300 }}
            onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 440, margin: 12, padding: '24px 20px 20px', borderRadius: 16, background: '#21253E', border: '1px solid #3E4368', fontFamily: 'Barlow Condensed, sans-serif', textAlign: 'center' }}
          >
            <div style={{ width: 48, height: 48, margin: '0 auto 12px', borderRadius: '50%', background: 'rgba(255,184,0,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Heart style={{ width: 24, height: 24, color: GOLD, fill: GOLD }} />
            </div>
            <h2 id="thanks-title" style={{ margin: '0 0 6px', fontFamily: 'Syne, sans-serif', fontSize: 20, fontWeight: 700, color: '#F6F6FF' }}>{copy.title}</h2>
            <p style={{ margin: 0, fontSize: 15, color: '#A2A6CC' }}>{copy.line}</p>
            {copy.split && <p style={{ margin: '10px 0 0', fontSize: 15, fontWeight: 600, color: GOLD }}>{copy.split}</p>}
            {copy.note && <p style={{ margin: '8px 0 0', fontSize: 12, color: '#646A96' }}>{copy.note}</p>}
            <button
              ref={btn}
              onClick={onClose}
              style={{ marginTop: 18, width: '100%', padding: '12px 0', border: 'none', borderRadius: 10, background: '#FF1564', color: '#fff', fontSize: 15, fontWeight: 700, cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif' }}
            >
              Back to the stream
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
