# SeeWhy LIVE design spec: live screens (one screen)

The companion to [DESIGN_SPEC.md](DESIGN_SPEC.md) (money screens), which sets
the voice, colours and type. Same rules: change one thing per pass (type,
layout, *or* colour), check it at 390×844, and read the diff.

## Page goal
A creator goes live without fear and stays live through the bumps; a viewer
lands, sees someone real, and stays. Every live screen serves one of those.

## Who arrives, and how they feel
| Screen | Arrives feeling | Should leave feeling |
|---|---|---|
| Go Live / OBS setup | nervous ("will it work, will anyone see me?") | ready: one green light, one big button |
| Live studio, mid-stream | busy, split attention | calm: problems are named once, with the fix |
| Viewer landing in a room | curious, a little guarded | welcome, safe, part of it |
| End of stream | drained, wants to know "was it worth it?" | proud: the numbers that matter, then rest |

Design for a few minutes in: the creator 20 minutes into a stream has no
attention to spare, so mid-stream messages must read in one glance.

## Reading order (test it: what do you see 1st, 2nd, missed?)
**Go Live:** 1. am I ready (the readiness light) · 2. the Go Live button ·
3. where it's going (destinations) · 4. setup details, folded away once they work.
**Viewer room:** 1. the creator, live · 2. what's happening (title, guests) ·
3. chat · 4. ways to support, quiet until wanted.

## The hook
**The readiness light**: one dot that is grey (not connected), amber (connecting
or recovering) or green (live), with a short label. It is the same dot on the
OBS card, the studio header and each destination, so a glance anywhere answers
"am I on air?". Green appears only when the server has confirmed it.

## Global styles
As in DESIGN_SPEC.md. Additionally: `--em` green is reserved for a confirmed
"on air" state; amber is for recovering; `--ac` pink for the one main action.

## Assets
The creator's own camera is the hero image. Room thumbnails use the live frame
or the creator's art, never a stock "streamer" photo.

## Behaviour
- **Status says what is true now.** "Reconnecting to YouTube…" while trying;
  "YouTube stopped. Check the stream key, then press Restart" when it gave up.
  Never "retrying" when nothing is.
- **Crew-only alerts stay with the crew.** Relay, encoder and key problems go
  to the host and co-hosts, never to viewers.
- **Recovery is announced once.** When something comes back, say so once
  ("Back on YouTube"), then return to quiet.
- **Secrets stay hidden.** Stream keys are masked by default, never in a URL,
  and Rotate says what it will cut off before it does.
- **Setup folds away.** Once the light is green, setup details collapse.

## Do not
- Don't show a toast for every automatic retry; one state, updated in place.
- Don't use red for something the app is already fixing; red means "you need to act".
- Don't celebrate viewer counts with pressure ("only 3 watching…").
- Don't show raw errors, internal names ("fanout", "ingress", "bridge") or codes to creators.
- Don't make a viewer sign in to see that a room is live.
