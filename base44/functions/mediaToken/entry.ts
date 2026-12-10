import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';

// Mints the media-server token for the signed-in Base44 user.
//
// The media server (SeeWhy's Node/VPS service) only trusts HS256 tokens signed
// with JWT_SECRET, and the platform's own session token is not one of those.
// That left every Google/Apple (and platform email) user with no media token:
// the RTMP pill, the ingest key and the per-guest recordings all 401'd. This
// exchanges a platform session for that token, so all sign-in methods work.
//
// The token is a media credential only (kind: 'media'); it carries the Base44
// user id so room-host checks line up with the ids the app stores.

function b64url(bytes) {
  const arr = new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlJson(obj) {
  return b64url(new TextEncoder().encode(JSON.stringify(obj)));
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    let secret = '';
    try {
      secret = secrets.get('JWT_SECRET') || '';
    } catch (e) {
      secret = '';
    }
    if (!secret) {
      return Response.json({ error: 'JWT_SECRET is not set for this app' }, { status: 503 });
    }

    const now = Math.floor(Date.now() / 1000);
    const payload = {
      userId: user.id,
      role: 'host',
      kind: 'media',
      iat: now,
      exp: now + 7 * 24 * 3600,
    };
    const signingInput = b64urlJson({ alg: 'HS256', typ: 'JWT' }) + '.' + b64urlJson(payload);

    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signingInput));

    return Response.json({
      token: signingInput + '.' + b64url(sig),
      userId: user.id,
      expiresAt: payload.exp,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}