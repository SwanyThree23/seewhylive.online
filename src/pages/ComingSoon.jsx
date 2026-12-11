import { Link } from 'react-router-dom';
import { createPageUrl } from '@/utils';

// Shown in place of features whose server side is not built yet, so old
// links land somewhere honest instead of a page whose saves silently fail.
export default function ComingSoon() {
  return (
    <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div style={{ textAlign: 'center', maxWidth: 420, fontFamily: 'Barlow Condensed, sans-serif' }}>
        <div style={{ fontSize: 40, marginBottom: 12 }}>🚧</div>
        <h1 style={{ fontSize: 28, fontWeight: 800, color: '#fff', margin: '0 0 8px' }}>Coming soon</h1>
        <p style={{ fontSize: 15, color: 'rgba(255,255,255,0.55)', margin: '0 0 20px' }}>
          This feature isn&apos;t ready yet. We&apos;ll turn it on as soon as it is.
        </p>
        <Link to={createPageUrl('CreatorDashboard')} style={{ color: '#D4AF37', fontWeight: 700, textDecoration: 'none' }}>
          ← Back to Dashboard
        </Link>
      </div>
    </div>
  );
}
