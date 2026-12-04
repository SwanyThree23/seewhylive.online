import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';

function pickFile(files) {
  const mp4 = (files || []).filter((f) => f && f.file_type === 'video/mp4' && f.link);
  if (!mp4.length) return null;
  const portrait = mp4.filter((f) => f.height >= f.width);
  const pool = portrait.length ? portrait : mp4;
  const sorted = pool.slice().sort((a, b) => Math.abs(a.height - 960) - Math.abs(b.height - 960));
  return sorted[0];
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const raw = Array.isArray(body.queries) ? body.queries : [];
    const queries = raw
      .filter((q) => typeof q === 'string' && q.trim().length > 0)
      .map((q) => q.trim().slice(0, 60))
      .slice(0, 8);
    if (!queries.length) return Response.json({ error: 'queries is required' }, { status: 400 });

    let apiKey = '';
    try {
      apiKey = secrets.get('PEXELS_API_KEY') || '';
    } catch (err) {
      apiKey = '';
    }
    if (!apiKey) return Response.json({ videos: {}, vendor_connected: false });

    const settled = await Promise.allSettled(
      queries.map(async (q) => {
        const url =
          'https://api.pexels.com/videos/search?query=' +
          encodeURIComponent(q) +
          '&orientation=portrait&per_page=3';
        const res = await fetch(url, {
          headers: { Authorization: apiKey },
          signal: AbortSignal.timeout(10000),
        });
        if (!res.ok) throw new Error('vendor ' + res.status);
        const data = await res.json();
        const list = Array.isArray(data.videos) ? data.videos : [];
        const video = list[0];
        if (!video) throw new Error('no video');
        const file = pickFile(video.video_files);
        if (!file) throw new Error('no file');
        return {
          q: q,
          payload: {
            url: file.link,
            poster: video.image || '',
            duration: video.duration || 0,
            credit: (video.user && video.user.name) || 'Pexels',
          },
        };
      })
    );

    const videos = {};
    settled.forEach((r) => {
      if (r.status === 'fulfilled' && r.value) videos[r.value.q.toLowerCase()] = r.value.payload;
    });

    return Response.json({ videos, vendor_connected: true });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}