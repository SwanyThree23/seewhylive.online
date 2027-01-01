# SeeWhy LIVE — what's done, and the beginner's launch checklist (phone only)

Everything here can be done from a phone browser. Nothing needs a laptop.

---

## 1. What is live in the app right now

| Feature | Where it lives | Works on |
|---|---|---|
| The live room opens as the live room | Any room card on Home or Discover → the room itself (room name in the header) | Phone, tablet, desktop |
| Everyone in the room, in real time | Header of the room: the green "N HERE" chip lists every person, updating live as they join/leave from any device | Every device at once |
| Studio Forge — room audio → transcript → content | Room header (sparkles icon, host only) or menu → Create & Stream → Studio Forge | Host |
| Podcast / Song / Mini Drama / Briefing generation | Studio Forge, step 2 | Host |
| Two separate consents (record me / allow selling) | Room lobby before you enter, and Studio Forge step 3 | Everyone |
| Server-enforced replay selling | Studio Forge step 3 — listing is refused unless every person in the room opted in | Host |

---

## 2. What is left to be "open for business"

Do these in order. Each is one screen in the Base44 dashboard.

### Step 1 — Publish the app
1. Open the app in the Base44 editor.
2. Tap **Publish** at the top of the editor (not in Settings).
3. Wait for the live link, then open it on your phone and sign in.

### Step 2 — Turn on payments (needed to actually charge for a replay or a ticket)
1. In the dashboard open **Integrations**.
2. Tap **Add connector** and choose **Stripe** (or **Base44 Payments**).
3. Follow the card on screen: it connects the account and shows the keys it needs.
4. Any key it asks for goes in **Secrets** — never in chat, never in a message.

Until this is connected, replays can be *listed* for sale (consent is enforced) but nobody can pay yet.

### Step 3 — Let people in
1. Open **App Users**.
2. Tap **Invite user**, enter the email, choose **user** (or **admin** for yourself).
3. Share the live link with your testers — they sign up with that email.

### Step 4 — Your own web address (optional)
1. Open **Domains**.
2. Either rename the free `…base44.app` address, or connect your own domain and copy the DNS records it shows into your registrar.

### Step 5 — The phone app (optional, but this is what makes it feel real)
1. Open **Mobile app** in the dashboard.
2. Set the app name, icon, splash image and start page.
3. Tap the build button. Choose **Android (APK)** to install straight onto phones, or **AAB** to publish on Google Play; **iOS** gives an IPA for App Store Connect.
4. Install the build on two phones before you announce anything.

### Step 6 — Run the security scan
1. Open **Security**.
2. Tap **Run scan** and fix anything it flags (most findings are one-tap fixes).

### Step 7 — The two-phone test (5 minutes)
1. Phone A: sign in, go to **Go Live**, create a room. Note the room name.
2. Phone B: sign in as a different user, open **Discover**, tap the room.
3. On Phone B, leave "Allow selling the replay" **off**, join, and confirm Phone A's header shows **2 HERE** and both names.
4. Phone A: open Studio Forge (sparkles icon) → start listening → talk for 30 seconds → Save → tap **Podcast**.
5. Phone A: in step 3, tap **List for sale** — it must be refused and name the person who hasn't agreed. Turn that person's opt-in on, then list again — it must succeed.

If step 3 shows one person only, the two phones are on different apps or one is signed out — check the header on both.

---

## 3. Honest limits

- **Live video between devices** uses direct peer connections. 2–6 people is smooth; larger rooms need the SFU toggle in the room header.
- **Live transcription** uses the phone's own speech service. On iPhone it needs Speech Recognition allowed for the browser/app; if it isn't available, type or paste the transcript instead — generation works exactly the same.
- **Transcripts, podcasts, songs, dramas and briefings are private to the host** who recorded them. Guests cannot read them.
- **Selling a replay** is blocked by the server, not by the screen. Even someone calling the app directly cannot list a replay while any participant has not opted in.
