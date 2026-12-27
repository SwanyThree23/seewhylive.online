# AI transcript of the whole stage

A show's transcript feeds Remix Studio (AI podcasts, songs, mini dramas, study guides, posts) and notebooks. Before this, it held only what the host's own browser heard, so guests' words were missing. Speech recognition is also unreliable on iPhones.

With **📝 AI transcript of the whole stage** on (host only, in the room), the server listens to each speaker who said yes, one at a time, and sends their speech to the speech-to-text API (Whisper). Every line carries the speaker's name (`Sam: ...`). The host's own voice is still transcribed by their browser when it's working, so it isn't done twice. (`server/lib/stageTranscriber.js`, `frontend/src/components/StageTranscript.jsx`.)

## Consent and protection

- **Asked first, enforced by the server.** Everyone on stage except the host gets an Allow / No thanks prompt. The server taps only people who tapped Allow, and checks again when each line arrives. Guests who aren't signed in can't be included.
- **Stop any time.** Stop ends that person's transcription at once. Audio not yet transcribed is thrown away unread, and their lines are removed from the show's transcript.
- **Separate yeses.** Being recorded, being transcribed and having a replay sold are three separate choices. Allow selling still governs replay sales (see Sell replays).
- **Audio isn't kept.** Only speech reaches the 30-second pieces, because silence is cut out first. Each piece is deleted once it's read. Transcripts are visible only to the host.
- **AI is labelled.** Anything Remix Studio makes from a transcript is shown as AI.
- **Limits.** Up to 8 speakers per room and 24 at once on the server. The feature needs an OpenAI key, either the server's (Admin → Server keys) or one lent for the show (📡 → Show AI keys). Every call appears in Admin → Server keys → Activity as "Speech to text".

## Always on

A host can tick **Always on for my shows**, in the room card or in Remix Studio. The whole-stage transcript then starts by itself once per show they host, as soon as an OpenAI key is available. If the host switches it off during a show, it stays off for the rest of that show. Guests are still asked in every show; a guest's yes never carries over to another show. With **auto-remix** on as well (Remix Studio), every show turns into the podcast, song or mini drama the host picked, with no tapping at all.
