# SeeWhy LIVE design spec (one screen)

Read this before changing any screen. Live screens (go live, studio, viewer room)
have their own page: [DESIGN_SPEC_LIVE.md](DESIGN_SPEC_LIVE.md). Change one thing per pass (type, layout,
*or* colour), then check it at 390×844 and read the diff to be sure nothing
else moved.

## Voice first
- **Never says:** exclusive, hustle, guaranteed, VIP, act now
- **Overuses:** live, together, yours, real, creator
- **The tweet:** "Go live, get paid fairly: 90% goes straight to you, every time."
- **Temperature:** warm and confident, never pushy. Neon is for *live*, not for pressure.

## Page goal
A fan should feel safe paying a creator they like, and the creator should see
it land. Every money screen serves those two moments.

## Who arrives, and how they feel
| Screen | Arrives feeling | Should leave feeling |
|---|---|---|
| Tip, gift, store, PPV, subscribe | cautious ("is this real money, where does it go?") | sure, and generous |
| Return from checkout | unsure it worked | thanked, by the creator by name |
| Creator earnings | hopeful, a little anxious | in control: real, refunded-out numbers |

## Reading order on a money screen (test it: what do you see 1st, 2nd, missed?)
1. What you get (the item, the event, the tier)
2. The price
3. **Where it goes:** the split bar, "90% to {creator}"
4. The button, which names the action and the amount ("Send $5")
5. The trust line, quiet: "Secure card checkout by Stripe · You can cancel any time" (subscriptions)

## The hook
**The split bar**: one thin bar, 90% gold (`--go`) for the creator, 10% muted
(`--bd`) for the platform, with labels underneath. It appears the same way on
every screen where a fan pays a creator, so fans learn it once and remember
it. Platform-only sales (store purchases outside a room) show no bar.

## Global styles
- **Colours:** use the tokens in `src/index.css`. `--ac` pink is for the main action and live states; `--go` gold is for money that reaches creators; `--em` green is for live and success only.
- **Type:** Syne for display, Barlow Condensed for UI, DM Mono for amounts. Bebas Neue only for big stats.
- **Space:** money cards get room to breathe (≥16px padding). Use one primary button per card.

## Assets
Use creator-supplied imagery (avatars, thumbnails, item art) first. With no
image, use an initial on a tinted tile. Never use stock or placeholder art
that pretends to be a creator.

## Behaviour
- Pay buttons say "Opening checkout…" while busy and can never double-submit.
- Below the $1 card minimum, the button is disabled and the label says why.
- Refunded or disputed payments disappear from totals and access.
- Failures: say what happened and what to do next, in one line. Never show a raw error code alone.

## Do not
- Don't use countdown pressure, fake scarcity, or "only N left" unless it is true.
- Don't use a paywall that hides the price until after a click.
- Don't put "Free" next to anything that costs money later.
- Don't stack a second loud gradient on a card that already has a primary action.
- Don't copy another platform's look; SeeWhy LIVE has its own.
