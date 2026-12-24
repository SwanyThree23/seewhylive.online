# AURA AI co-host (talking)

The host turns it on in the room (**AI CO-HOST** under the stage) and picks a personality (Kind, Hype, Calm, Sassy).
Then saying "AURA" and a question on camera, and pausing, gets a short spoken answer. It is always shown as AI.

How it works:
- **Listening:** the host's and co-hosts' browser speech recognition (co-hosts' lines go only to AURA), the same one live captions use. While the co-host is on, it runs even before the host goes live; those lines go only to AURA, not to captions or the transcript. No extra speech-to-text service is used.
- **Chat:** signed-in viewers ask with `@aura …` (or `aura, …` / `hey aura …` at the start of a message). A chat question is answered right away (no pause to wait for), within the same limits, plus one question per person every 20 s (the host and co-hosts are exempt). Chat lines go into AURA's context marked "(in chat)" and, like speech, never to free models.
- **Turn-taking:** it answers only after the wake word "AURA" and about 1.2 s of quiet. More talking pushes the answer back.
- **Barge-in:** a person speaking while AURA talks stops it on every device. AURA's own voice picked up by the host's mic is recognised and ignored.
- **Voice:** each device speaks the line with its own built-in voice (nothing is streamed). Anyone can turn AURA's voice off on their own device; the line still shows with an **AI** tag.
- **Limits:** one answer at a time, at least 6 s apart, at most 30 an hour per room. People's speech is never sent to free models.
- **Who can switch it:** only the room's host (checked on the server). It turns off when the room ends.

Code: `server/lib/auraCohost.js` (tests: `server/test/auraCohost.test.js`), socket events `aura-cohost:*` in `server/index.js`, UI `frontend/src/components/AuraCohost.jsx`.

Not built yet:
- Viewers watching through a restream (YouTube, Twitch) don't hear it, because the voice plays on each device rather than in the program audio.
- Browsers without speech recognition (Firefox) can't use it to listen; the host sees a message.
