import React, { useState } from 'react';

// "What's new" carousel — shown once per release. Bump WHATS_NEW_VERSION and
// edit SLIDES when shipping new features worth announcing.

export var WHATS_NEW_VERSION = '2026-12-show-plan';
var STORAGE_KEY = 'sw_whats_new_seen';

var GOLD = 'var(--gold)';
var INK = 'var(--text)';
var MUTED = 'var(--muted)';
var FONT = "'Barlow Condensed',sans-serif";
var MONO = "'DM Mono',monospace";

// Newest first. Only the newest MAX_SLIDES are shown, so the carousel stays short.
var MAX_SLIDES = 8;
var ALL_SLIDES = [
  { art: '📋', title: 'Plan your show',
    body: 'Tap 📋 in your room for a show plan: the parts of your show with a timer. Start from a ready-made plan for podcasts, sets, Q&As, game nights and more. A strip shows what\u2019s on, the time left and what\u2019s next. Your co-hosts see it too; viewers don\u2019t.',
    cta: null },
  { art: '🎛', title: 'Fine-tune your comic style',
    body: 'Under the style picker, tap Fine-tune to set the lines, colours, light and texture, and add a subtle touch of a second style. Your style card is saved, so every comic in a series looks the same.',
    cta: 'Open Remix Studio', tab: 'remix' },
  { art: '📱', title: 'Comics for Stories & Reels',
    body: 'Download your comic at 1080 \u00d7 1920 for Stories, Reels and TikTok, with the bottom left clear for your captions. Check panel 1 before drawing the rest, and fix just one panel if something\u2019s off.',
    cta: 'Open Remix Studio', tab: 'remix' },
  { art: '🚪', title: 'Private rooms with a door',
    body: 'Tap 🌐 Public next to SHARE to make your room private. New people knock and you tap Let in, or add them to your guest list by @name so they walk straight in. Your invite link still works too.',
    cta: null },
  { art: '🏷', title: 'Names on screen',
    body: 'Tap 🏷 in your room to add a short label under each guest’s tile, like a job title or where they’re calling from. Everyone watching sees it.',
    cta: null },
  { art: '🎨', title: 'Pick your comic’s style',
    body: 'On Pro and Studio, choose Bold comic, Ink & tone, Watercolour, Pop art or Noir before you draw. The meter shows how many comics you have left today, and you can download the finished comic as one page.',
    cta: 'Open Remix Studio', tab: 'remix' },
  { art: '🎛', title: 'Customise your podcast',
    body: 'In Remix Studio, open a show or a notebook and tap Customise a podcast. Pick a recap, debate, news desk, drama or solo show, the hosts\u2019 voices, the tone, 2 to 8 minutes, the language, and add your own direction.',
    cta: 'Open Remix Studio', tab: 'remix' },
  { art: '🖼', title: 'Your show as a comic',
    body: 'Comic storyboard turns a show into 6 comic panels with captions and speech bubbles. On Pro and Studio, tap Draw the pictures and every panel is drawn for you. On any plan, copy the picture prompts into your favourite image tool.',
    cta: 'Open Remix Studio', tab: 'remix' },
  { art: '🎁', title: 'Gift cards for your shop',
    body: 'Fans can buy a $5 to $50 gift card on your song and replay pages and send it to a friend. You get 90% as soon as it\u2019s bought, and cards never expire. Turn them on or off under Earn.',
    cta: 'Open Earn', tab: 'money' },
  { art: '✅', title: 'Ready before you join',
    body: 'Before a guest joins your stage on camera, they see their camera, a mic level meter and a connection check, so problems show up before the audience sees them. OBS users who can\u2019t connect get a one-tap switch to WHIP.',
    cta: null },
  { art: '📝', title: 'Your whole stage, transcribed',
    body: 'Turn on \u{1F4DD} AI transcript in your room and everyone on stage goes into the show\u2019s transcript with their name, not just you. Then make AI podcasts, songs and mini dramas, or ask a notebook about it, in Remix Studio.',
    cta: 'Open Remix Studio', tab: 'remix' },
  { art: '🤝', title: 'Guests choose',
    body: 'Each guest is asked first and is only transcribed after tapping Allow. They can stop any time, which removes their lines. Audio isn\u2019t kept. Being recorded, being transcribed and having a replay sold are three separate yeses.',
    cta: null },
  { art: '🎬', title: 'Sell your replays',
    body: 'In your room, open 📡 and tap Record under Sellable replay. When the show ends, set a price under Earn \u2192 Sell replays. Fans get a 1-minute preview, and you keep 90%.',
    cta: 'Open Sell replays', tab: 'replaysales' },
  { art: '✅', title: 'Nothing sells without your OK',
    body: 'Being on stage means you agree to be recorded, not to have the replay sold. A replay only goes on sale when everyone on it taps Allow selling, and you can change your mind any time under Sell replays \u2192 Replays I\u2019m in.',
    cta: null },
  { art: '📓', title: 'Notebooks and auto-remix',
    body: 'Put shows and notes in a notebook and ask questions with sources, or make a briefing, FAQ, timeline or podcast from them. Turn on auto-remix and every saved show becomes a podcast, song or mini drama on its own.',
    cta: 'Open Remix Studio', tab: 'remix' },
  { art: '🎙', title: 'Voice typing',
    body: 'Tap the mic next to a box and talk. Your words are typed in, with the ums and repeats taken out.',
    cta: null },
  { art: '🧩', title: 'Templates',
    body: 'Pick the kind of show you make and get the tools, a show to schedule, a newsletter, a go-live post and polls ready to use. Templates also sit right inside the forms where you write.',
    cta: 'Open Templates', tab: 'templates' },
  { art: '💿', title: 'Sell your songs',
    body: 'Put a song from your show up for sale as an MP3, from $0.99 to $50. Fans hear a 30-second preview first, and you keep 90% of every sale. Add the story behind the song if you like.',
    cta: 'Open Remix Studio', tab: 'remix' },
  { art: '🎶', title: 'A music shelf on your profile',
    body: 'Your songs for sale now sit in a MUSIC section on your profile. Fans can play the preview right there and buy when they\u2019re ready.',
    cta: 'Open Profile', tab: 'profile' },
  { art: '✉️', title: 'Your own newsletter',
    body: 'Fans sign up from your live room, then you write and send them updates from Grow \u2192 Newsletter. You see how many signed up, never their addresses, and every email has an unsubscribe link.',
    cta: 'Open Newsletter', tab: 'newsletter' },
  { art: '🪄', title: 'Remix Studio',
    body: 'Every show you host is transcribed and saved for you alone. Turn it into a podcast you can listen to, a song, a mini drama, a study guide or social posts, or ask it questions.',
    cta: 'Open Remix Studio', tab: 'remix' },
  { art: '🎵', title: 'Songs from your show',
    body: 'Make the song turns your show\u2019s lyrics into a track you can play and download. Copy for Suno sends the same style and lyrics to Suno in one tap.',
    cta: null },
  { art: '📡', title: 'Check your channel before you go live',
    body: 'Guests can test their YouTube, Twitch, Facebook or custom channel first. Nothing is broadcast during the check, so no surprise live post.',
    cta: null },
  { art: '🦋', title: 'Bluesky',
    body: 'Link Bluesky with an app password. Post with a picture, schedule posts for later, see the reach of each post, and post a clip in one tap from Clip insights. Find it under Share.',
    cta: 'Open Share', tab: 'share' },
  { art: '📝', title: 'You\u2019ll always know',
    body: 'Rooms show TRANSCRIBED when what\u2019s said is saved for the host, and REC when people on stage are recorded. Only the host sees the transcript.',
    cta: null },
  { art: '🟢', title: 'See who’s live — and who’s talking',
    body: 'Discover now shows live room cards: who is on stage, who is speaking, and how many people are there. One tap to Enter Room.',
    cta: 'Open Discover', tab: 'discover' },
  { art: '✓✓', title: 'That’s a wrap — but not goodbye',
    body: 'When a stream ends, viewers can keep the conversation going in the host’s community. The room chat is saved.',
    cta: null },
  { art: '📈', title: 'Replays that show the best bits',
    body: 'The replay timeline lights up where chat and gifts spiked. Jump to chapters, change speed, bookmark moments, and share.',
    cta: 'Watch replays', tab: 'vod' },
  { art: '✂️', title: 'Moments',
    body: 'Type !clip in chat to mark a moment. It shows up in the Moments feed once the replay is published — with a Full replay button.',
    cta: 'See Moments', tab: 'vod' },
];
export var SLIDES = ALL_SLIDES.slice(0, MAX_SLIDES);

export function shouldShowWhatsNew(storage) {
  try { return (storage || window.localStorage).getItem(STORAGE_KEY) !== WHATS_NEW_VERSION; }
  catch (e) { return false; }
}

export function markWhatsNewSeen(storage) {
  try { (storage || window.localStorage).setItem(STORAGE_KEY, WHATS_NEW_VERSION); } catch (e) {}
}

export default function WhatsNew(props) {
  var [i, setI] = useState(0);
  var slide = SLIDES[i];
  var last = i === SLIDES.length - 1;

  var close = function() { markWhatsNewSeen(); props.onClose(); };
  var go = function(tab) { markWhatsNewSeen(); props.onClose(); if (tab && props.onNavigate) props.onNavigate(tab); };

  return (
    <div role="dialog" aria-label="What's new" data-testid="whats-new"
      style={{ position: 'fixed', inset: 0, zIndex: 9400, background: 'rgba(var(--bg-rgb),.86)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ width: '100%', maxWidth: 420, background: 'linear-gradient(180deg,var(--surf),var(--bg))', border: '1px solid rgba(var(--gold-rgb),.25)', borderRadius: 22, padding: '20px 20px 18px', boxShadow: '0 10px 40px rgba(0,0,0,.6)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
          <div>
            <div style={{ fontFamily: MONO, fontSize: 9, letterSpacing: 1.2, color: 'var(--gold-ink)' }}>WHAT'S NEW · {i + 1}/{SLIDES.length}</div>
            <div style={{ fontFamily: FONT, fontSize: 26, fontWeight: 700, color: INK, lineHeight: 1.1, marginTop: 4 }}>{slide.title}</div>
          </div>
          <button onClick={close} aria-label="Close" style={{ background: 'none', border: 'none', color: MUTED, fontSize: 22, cursor: 'pointer', lineHeight: 1 }}>✕</button>
        </div>

        <div aria-hidden="true" style={{ marginTop: 14, height: 150, borderRadius: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 64, color: 'var(--gold-ink)', background: 'radial-gradient(ellipse at 50% 40%, rgba(var(--gold-rgb),.14), var(--card) 70%)', border: '1px solid rgba(var(--gold-rgb),.15)' }}>
          {slide.art}
        </div>

        <div style={{ fontFamily: FONT, fontSize: 17, color: INK, opacity: .9, lineHeight: 1.4, marginTop: 14, minHeight: 72 }}>{slide.body}</div>

        {slide.cta && (
          <button onClick={function() { go(slide.tab); }}
            style={{ display: 'block', margin: '12px auto 0', padding: '10px 22px', borderRadius: 999, border: 'none', background: 'linear-gradient(90deg,var(--gold),#E2C46E)', color: 'var(--on-gold)', fontFamily: FONT, fontSize: 17, fontWeight: 700, cursor: 'pointer' }}>
            {slide.cta}
          </button>
        )}

        <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
          <button onClick={i === 0 ? close : function() { setI(i - 1); }}
            style={{ flex: 1, padding: '13px 0', borderRadius: 14, border: '1px solid rgba(var(--ink-rgb),.2)', background: 'transparent', color: INK, fontFamily: FONT, fontSize: 17, fontWeight: 700, cursor: 'pointer' }}>
            {i === 0 ? 'Close' : 'Back'}
          </button>
          <button onClick={last ? close : function() { setI(i + 1); }}
            style={{ flex: 1, padding: '13px 0', borderRadius: 14, border: '1px solid var(--gold)', background: 'var(--gold)', color: 'var(--on-gold)', fontFamily: FONT, fontSize: 17, fontWeight: 700, cursor: 'pointer' }}>
            {last ? 'Finish' : 'Next'}
          </button>
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginTop: 14 }} role="tablist">
          {SLIDES.map(function(_, k) {
            return <button key={k} role="tab" aria-selected={k === i} aria-label={'Slide ' + (k + 1)} onClick={function() { setI(k); }}
              style={{ width: 10, height: 10, borderRadius: 999, padding: 0, cursor: 'pointer', border: '1px solid ' + (k === i ? GOLD : 'rgba(var(--ink-rgb),.3)'), background: k === i ? GOLD : (k < i ? 'rgba(var(--ink-rgb),.3)' : 'transparent') }} />;
          })}
        </div>
      </div>
    </div>
  );
}
