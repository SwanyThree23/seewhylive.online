import { useEffect } from 'react';
import { ensureMediaToken } from '@/lib/ingestApi';

// Runs once per signed-in session: trades the Base44 session for a media-server
// token so the RTMP pill, the ingest key and per-guest recordings work for every
// sign-in method, not just the ones that hit the old email/password route.
export default function useMediaToken(enabled) {
  useEffect(function() {
    if (!enabled) return;
    ensureMediaToken();
  }, [enabled]);
}