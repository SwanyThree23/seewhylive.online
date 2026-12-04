import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

function parseHost(raw: string) {
  try {
    const url = new URL(raw);
    return url.hostname || null;
  } catch (_) {
    return null;
  }
}

async function probe(host: string, timeoutMs = 4000) {
  const started = Date.now();
  try {
    const res = await fetch('https://' + host + '/', {
      method: 'HEAD',
      signal: AbortSignal.timeout(timeoutMs),
      redirect: 'manual',
    });
    // Any HTTP answer (even 4xx) means the ingest host is reachable.
    return { reachable: true, ping_ms: Date.now() - started, http_status: res.status };
  } catch (_) {
    return { reachable: false, ping_ms: null, http_status: null };
  }
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth
      .me()
      .catch((e: { status?: number }) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const targets = Array.isArray(body?.targets) ? body.targets.slice(0, 20) : [];
    if (targets.length === 0) {
      return Response.json({ error: 'targets is required' }, { status: 400 });
    }

    const results = await Promise.all(
      targets.map(async (t: { id?: string; server_url?: string }) => {
        const host = parseHost(String(t?.server_url || ''));
        if (!host) {
          return { id: t?.id ?? null, host: null, reachable: false, ping_ms: null, http_status: null };
        }
        const check = await probe(host);
        return { id: t?.id ?? null, host, ...check };
      })
    );

    return Response.json({ results, checked_at: new Date().toISOString() });
  } catch (error) {
    return Response.json(
      { error: (error as Error)?.message || 'Health check failed' },
      { status: 500 }
    );
  }
}