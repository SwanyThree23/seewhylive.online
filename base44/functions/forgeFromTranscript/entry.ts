import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

/*
 * Turns a room's spoken transcript into finished content the host can publish:
 * a podcast episode, a song, a mini drama, or NotebookLM-style briefing notes.
 * Host-only: the transcript must belong to the caller.
 */

const KINDS = {
  podcast: `Write a complete podcast episode script built from this live-room conversation.
Structure it as: cold open (2-3 sentences that hook a listener), intro, 3-5 titled segments that follow the actual conversation, a "key takeaways" list, and a closing outro with a call to action.
Include speaker turns (HOST / GUEST) where the transcript shows a back-and-forth. Keep it spoken-word natural, no stage directions beyond [pause], [laughs] style cues. 700-1100 words.`,

  song: `Write a finished song built from the themes, phrases and feelings in this conversation.
Give it a title, a genre and tempo suggestion, then full lyrics with clear section labels (Verse 1, Pre-Chorus, Chorus, Verse 2, Bridge, Final Chorus), and finish with short production notes (instrumentation, key, mood, vocal delivery).
Use the real phrases from the transcript as hooks where they land. Rhyme properly and keep the meter singable.`,

  drama: `Write a short mini-drama (3-5 minutes of screen time) inspired by this conversation.
Open with a one-line logline, then a scene-by-scene script with sluglines (INT./EXT. — PLACE — TIME), character names in caps, dialogue, and brief action lines.
Keep it to 2-3 characters pulled from the transcript, give it a clear conflict, a turn, and a button ending. End with a one-line "based on" credit.`,

  notes: `Turn this into a NotebookLM-style briefing document.
Produce: a 4-line executive summary, then "Key ideas" as 6-10 numbered points with a one-sentence explanation each, then "Notable quotes" with 4-6 direct quotes from the transcript, then "Open questions" (3-5), then "Study guide" with 5 questions and short answers, and finally "Suggested next steps".
Use markdown headings and bullets. Be faithful to what was actually said; do not invent facts.`,
};

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const transcriptId = String(body.transcriptId || '').trim();
    const kind = String(body.kind || 'podcast').trim().toLowerCase();
    if (!transcriptId) return Response.json({ error: 'transcriptId is required' }, { status: 400 });
    if (!KINDS[kind]) return Response.json({ error: 'Unknown kind' }, { status: 400 });

    const transcript = await base44.entities.RoomTranscript.get(transcriptId)
      .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!transcript) return Response.json({ error: 'Transcript not found' }, { status: 404 });
    if (transcript.host_id !== user.id) return Response.json({ error: 'Forbidden' }, { status: 403 });

    const text = String(transcript.text || '').slice(0, 24000);
    if (text.trim().length < 40) {
      return Response.json({ error: 'This transcript is too short to build from.' }, { status: 400 });
    }

    const result = await base44.integrations.Core.InvokeLLM({
      prompt: `${KINDS[kind]}

Room: "${transcript.room_title || 'Live room'}"
Host: ${user.full_name || 'the host'}

TRANSCRIPT:
"""
${text}
"""

Return JSON only.`,
      response_json_schema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          summary: { type: 'string' },
          body: { type: 'string' },
          tags: { type: 'array', items: { type: 'string' } },
        },
        required: ['title', 'body'],
      },
    });

    const creation = await base44.entities.AICreation.create({
      host_id: user.id,
      room_id: transcript.room_id || '',
      transcript_id: transcript.id,
      kind,
      title: String(result?.title || 'Untitled').slice(0, 160),
      summary: String(result?.summary || '').slice(0, 600),
      body: String(result?.body || ''),
      tags: Array.isArray(result?.tags) ? result.tags.slice(0, 8).map(String) : [],
      status: 'ready',
    });

    return Response.json({ creation });
  } catch (error) {
    if (error.status === 429) {
      const { headers } = error.originalError?.response ?? error.response ?? error;
      return Response.json({ error: error.message }, { status: 429, headers: { 'Retry-After': headers?.get?.('retry-after') ?? '60' } });
    }
    return Response.json({ error: error.message }, { status: 500 });
  }
}