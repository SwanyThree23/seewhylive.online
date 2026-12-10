# Age assurance and safety

## Who can do what

| | Age | Checked by the server at |
|---|---|---|
| Watch a room | **18+** | `join-room` (every join) |
| Host, co-host, stage guest, panel seat | **21+** | `join-room`, `promote-guest`, `stage-invite`, stage approval (`stageQueue.promote`), `panel:join`, **every send transport** (nothing reaches the camera without passing), WHIP publish, RTMP stream-key publish |
| Embedded player | none | It plays over WHEP/HLS and never joins a room |

Hosts, co-hosts and stage guests need an account. Viewers without an account send their date of birth with every join.

## Date of birth
- It is required. The old checkbox-only pass and the optional birth year are gone.
- It is stored **once per account** (`age_assurance` table). It can't be changed afterwards; only an ID check can correct it. There is no "go back and pick another year".
- Someone who declares an age under 18 stays locked on that account. For viewers without an account, an under-18 declaration locks that device (an HMAC of the IP and user agent; the raw IP is never stored) for 24 hours.
- `GET /api/age/status` says what the account may do. It never returns the date itself.

## ID check (Stripe Identity)
- `POST /api/age/verify-id` starts a Stripe Identity session: a government ID plus a live selfie that must match it.
- When the `identity.verification_session.verified` webhook arrives, the server stores only the verified date of birth (`method = 'id'`). Stripe keeps the document; SeeWhy does not.
- Set `AGE_VERIFY_BROADCASTERS=id` to require an ID check from everyone who goes on camera. The default only requires a date of birth.
- An ID check clears a suspected-minor flag if it shows 18+. An adult who has passed an ID check can't be re-flagged by reports.

## Suspected minors
- **Hosts and co-hosts:** in the report sheet, "Flag as under 18" takes the person out of the room straight away. The account is blocked from watching and from the camera until it passes an ID check.
- **Viewers:** two or more people reporting the same person as "may be under 18" in one room within 10 minutes does the same.

## Reports
- Every chat message has a ⚑ button, and the host's stage-tile menu has "Report / flag age".
- A report names a message id; the server looks up the sender itself, so chat never exposes user ids.
- Categories: may be under 18, child sexual exploitation, self-harm, violence, harassment, hate, sexual content, scam, impersonation, spam, other. The first three are urgent and sort to the top of the queue.
- Duplicate reports (same reporter, person and category within 10 minutes) count once. A reporter can file at most 10 reports an hour.
- Three distinct reporters in one room within 10 minutes mute the person in that room's chat for 30 minutes.
- The room's hosts see each report live (`safety:report`) along with any automatic action (`safety:auto-action`).
- Admin queue: `GET /api/safety/reports`, `POST /api/safety/reports/:id/resolve` (`dismissed | warned | removed | flag_minor | banned`), and `GET /api/safety/audit`. All need the admin or owner role.

## Chat guard
Chat from viewers has these hidden: phone numbers, email addresses, street addresses, and off-platform payment handles ($cashtags, Venmo, PayPal, Zelle, Chime). This stops doxxing, attempts to move people (often minors) off-platform, and payment scams. It also keeps every payment on Stripe at 90/10. Hosts and co-hosts are not filtered. The sender gets a notice.

## Audit log
Every report, automatic action, flag, resolution, chat-guard hit and ID check is written to `safety_audit`.
