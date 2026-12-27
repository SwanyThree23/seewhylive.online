// Creator templates: starter kits for kinds of shows, and ready-to-edit text.
// A kit can (1) focus the menu on the tools that kind of show needs, (2) fill in
// a show for Schedule and (3) an issue for Newsletter. Text in [brackets] is
// for the creator to replace.

export var KITS = [
  { id: 'podcast', emoji: '🎙', label: 'Podcast or talk show', blurb: 'Talk with guests, take calls, turn it into episodes.',
    tools: ['room', 'stage', 'green', 'schedule', 'replay', 'replaysales', 'clips', 'remix', 'newsletter', 'share', 'money'],
    show: { title: '[Show name] · Episode [number]: [topic]', desc: 'This week we talk about [topic] with [guest]. Bring your questions: we take them live from chat and on stage.', cat: 'Podcast', recur: 'weekly' },
    newsletter: { subject: 'New episode: [topic]', body: 'Hi everyone,\n\nThis week on [show name] we talked about [topic] with [guest].\n\nThe best moment: [one line].\n\nWatch the replay on my page, and tell me what we should cover next.\n\nSee you live on [day] at [time],\n[your name]' },
    post: '🎙 Live now: [show name] with [guest]. We\u2019re talking [topic]. Come ask your questions 👇' },
  { id: 'music', emoji: '🎵', label: 'Music set or DJ', blurb: 'Perform, take requests, sell your songs.',
    tools: ['room', 'sfx', 'music', 'musicvid', 'overlay', 'schedule', 'clips', 'remix', 'money', 'merch', 'share'],
    show: { title: '[Artist name] live: [set name]', desc: 'A live set of [genre]. Requests open in chat, and new songs are on my music shelf.', cat: 'Music', recur: 'weekly' },
    newsletter: { subject: 'New music and my next live set', body: 'Hi everyone,\n\nI just put out [song name]. It\u2019s on my music shelf now.\n\nThe story behind it: [one or two lines].\n\nNext live set: [day] at [time]. Bring requests.\n\n[your name]' },
    post: '🎵 Going live with a [genre] set. Requests open in chat. New song [song name] is out now 🔥' },
  { id: 'qa', emoji: '🙋', label: 'Q&A or ask me anything', blurb: 'Answer fans live, bring people up to ask.',
    tools: ['room', 'stage', 'schedule', 'replay', 'clips', 'newsletter', 'share', 'guardian'],
    show: { title: 'Ask me anything: [topic]', desc: 'An open Q&A about [topic]. Raise your hand to come on stage, or drop your question in chat.', cat: 'Education', recur: 'none' },
    newsletter: { subject: 'Your questions, answered', body: 'Hi everyone,\n\nThanks for all your questions at the Q&A. The top three:\n\n1. [question]: [short answer]\n2. [question]: [short answer]\n3. [question]: [short answer]\n\nThe full replay is on my page.\n\n[your name]' },
    post: '🙋 Live Q&A now about [topic]. Raise your hand to come on stage, or ask in chat 👇' },
  { id: 'gaming', emoji: '🎮', label: 'Gaming night', blurb: 'Play, battle viewers, clip the best moments.',
    tools: ['room', 'overlay', 'battles', 'pkbattle-arena', 'trivia', 'classic', 'schedule', 'clips', 'fanout', 'money'],
    show: { title: '[Game] night: [challenge]', desc: 'Playing [game] tonight. [Challenge or goal]. Viewer battles at the end.', cat: 'Gaming', recur: 'weekly' },
    newsletter: { subject: 'This week\u2019s best plays', body: 'Hi everyone,\n\nThe best clip from this week: [moment].\n\nNext game night: [day] at [time], playing [game].\n\n[your name]' },
    post: '🎮 Live: [game] night. Goal tonight: [challenge]. Viewer battles at the end ⚔️' },
  { id: 'class', emoji: '🎓', label: 'Workshop or class', blurb: 'Teach, take questions, sell the replay.',
    tools: ['room', 'stage', 'panel', 'schedule', 'replay', 'vod', 'newsletter', 'money', 'share'],
    show: { title: 'Workshop: [skill] in [time]', desc: 'Learn [skill] step by step. Bring [what to bring]. Questions at the end.', cat: 'Education', recur: 'none' },
    newsletter: { subject: 'Notes from the [skill] workshop', body: 'Hi everyone,\n\nThanks for coming to the workshop. The key steps:\n\n1. [step]\n2. [step]\n3. [step]\n\nThe replay is on my page. Next workshop: [topic] on [day].\n\n[your name]' },
    post: '🎓 Free workshop live now: [skill] in [time]. Join and bring questions 👇' },
  { id: 'watchparty', emoji: '🍿', label: 'Watch party', blurb: 'Watch together and react live.',
    tools: ['room', 'watchparty', 'stage', 'schedule', 'share', 'guardian'],
    show: { title: 'Watch party: [what we\u2019re watching]', desc: 'We\u2019re watching [what] together. React in chat, and join the stage at half-time.', cat: 'Sports', recur: 'none' },
    newsletter: { subject: 'Watch party on [day]', body: 'Hi everyone,\n\nJoin me on [day] at [time] to watch [what] together.\n\nBring snacks and your hot takes.\n\n[your name]' },
    post: '🍿 Watch party starting: [what]. Come react with us 👇' },
  { id: 'battle', emoji: '⚔️', label: 'Battle or tournament', blurb: 'Head-to-head rounds, brackets and prizes.',
    tools: ['room', 'battles', 'vsbattle', 'pkbattle-arena', 'leaderboard', 'schedule', 'clips', 'money', 'share'],
    show: { title: '[Event name]: round [number]', desc: '[Number] players, head-to-head. Winner takes [prize]. Gifts count toward the score.', cat: 'Tournament', recur: 'none' },
    newsletter: { subject: '[Event name] results', body: 'Hi everyone,\n\nWhat a night. [Winner] took the title against [runner-up].\n\nBest moment: [moment].\n\nNext round: [day] at [time].\n\n[your name]' },
    post: '⚔️ [Event name] is live. [Player] vs [player]. Who are you backing? 👇' },
  { id: 'story', emoji: '🎬', label: 'Stories and audio dramas', blurb: 'Tell stories, release episodes in a series.',
    tools: ['room', 'remix', 'avatar', 'sfx', 'schedule', 'replay', 'newsletter', 'money', 'share'],
    show: { title: '[Series name] · Episode [number]: [title]', desc: 'A new chapter of [series name]. [One-line hook].', cat: 'Podcast', recur: 'weekly' },
    newsletter: { subject: 'Episode [number] of [series name] is out', body: 'Hi everyone,\n\nEpisode [number], [title], is out now.\n\n[One-line hook, no spoilers.]\n\nListen on my page.\n\n[your name]' },
    post: '🎬 New episode of [series name] out now: [title]. [One-line hook] 🎧' },
];

export var TEXT = [
  { group: 'Go-live posts', id: 'golive-short', label: 'Short and punchy', text: '🔴 Live now: [what the show is]. Come hang out 👇' },
  { group: 'Go-live posts', id: 'golive-guest', label: 'With a guest', text: '🔴 Live with [guest] talking about [topic]. Questions welcome 👇' },
  { group: 'Go-live posts', id: 'golive-soon', label: 'Starting soon', text: '⏰ Going live in [minutes] minutes: [show]. Set a reminder 👇' },
  { group: 'Show descriptions', id: 'desc-weekly', label: 'Weekly show', text: 'Every [day] at [time]: [what happens]. New here? Say hi in chat.', use: 'schedule' },
  { group: 'Show descriptions', id: 'desc-special', label: 'Special event', text: 'One night only: [event]. [What makes it special]. Don\u2019t miss it.', use: 'schedule' },
  { group: 'Newsletter issues', id: 'nl-recap', label: 'Weekly recap', text: 'Subject: This week on [show]\n\nHi everyone,\n\nThe best moment this week: [moment].\n\nComing up: [next show] on [day].\n\n[your name]', use: 'newsletter' },
  { group: 'Newsletter issues', id: 'nl-launch', label: 'New release', text: 'Subject: [Thing] is out now\n\nHi everyone,\n\n[Thing] is out now. [Why you made it, one line].\n\nGet it on my page.\n\n[your name]', use: 'newsletter' },
  { group: 'Pinned chat', id: 'chat-rules', label: 'Chat rules', text: 'Welcome in 👋 Be kind, no spam, no links without asking. Raise your hand to come on stage.' },
  { group: 'Pinned chat', id: 'chat-support', label: 'Ways to support', text: 'Enjoying the show? Follow, share the link, or send a gift. Creators keep 90% here 💛' },
  { group: 'Thank-you messages', id: 'thanks-end', label: 'End of show', text: 'Thank you for being here tonight 💛 Next show: [day] at [time]. The replay is on my page.' },
  { group: 'Thank-you messages', id: 'thanks-gift', label: 'For a gift', text: 'Thank you so much, [name]! That means a lot 🙏' },
  { group: 'Song and episode stories', id: 'story-song', label: 'Song story', text: 'I wrote this after [moment]. It\u2019s about [what it\u2019s about]. Made live on stream with you all.' },
  { group: 'Song and episode stories', id: 'story-episode', label: 'Episode logline', text: 'When [character] [inciting event], [they] must [goal] before [stakes].' },
  { group: 'Collabs and sponsors', id: 'collab-dm', label: 'Collab invite', text: 'Hey [name]! I love your [content]. Want to come on my show on [day] to talk about [topic]? I\u2019ll share the link with my followers.' },
  { group: 'Collabs and sponsors', id: 'sponsor-read', label: 'Sponsor read', text: 'Today\u2019s show is supported by [sponsor]. [One line on what they do]. Use code [code] for [offer].' },
];

// Hand a template to another tab: it reads it once when it opens.
export function handTemplate(target, data) {
  try { sessionStorage.setItem('sw_tpl_' + target, JSON.stringify(data)); } catch (e) { /* private mode */ }
}
export function takeTemplate(target) {
  try {
    var v = sessionStorage.getItem('sw_tpl_' + target);
    if (!v) return null;
    sessionStorage.removeItem('sw_tpl_' + target);
    return JSON.parse(v);
  } catch (e) { return null; }
}

// "Subject: ..." first line → { subject, body } for Newsletter.
export function splitSubject(text) {
  var m = /^Subject:\s*(.+)\n+/.exec(String(text || ''));
  return m ? { subject: m[1].trim(), body: String(text).slice(m[0].length) } : { subject: '', body: String(text || '') };
}

export function fillName(text, name) {
  return name ? String(text).replace(/\[your name\]/g, name) : String(text);
}

// Focus mode: the menu shows only a kit's tools (plus Templates and whatever is open).
var FOCUS_KEY = 'sw_focus';
export function getFocus() {
  try { var f = JSON.parse(localStorage.getItem(FOCUS_KEY) || 'null'); return f && Array.isArray(f.tools) ? f : null; } catch (e) { return null; }
}
export function setFocus(kit) {
  try {
    if (kit) localStorage.setItem(FOCUS_KEY, JSON.stringify({ kit: kit.id, label: kit.label, tools: kit.tools }));
    else localStorage.removeItem(FOCUS_KEY);
  } catch (e) { /* private mode */ }
  try { window.dispatchEvent(new Event('sw-focus')); } catch (e) { /* old browser */ }
}
export function focusFilter(tabs, focus, keepId) {
  if (!focus) return tabs;
  var out = tabs.filter(function (t) { return t.id === 'templates' || t.id === keepId || focus.tools.indexOf(t.id) !== -1; });
  return out.length ? out : tabs;
}

// Ready polls for the live room, by kind of show ('any' fits every show).
// Up to 4 options, matching the room's poll limits (question 200, option 80).
export var POLLS = [
  { id: 'p-next', kit: 'any', q: 'What should we do next?', opts: ['Keep going', 'Switch it up', 'Take questions', 'Wrap up'] },
  { id: 'p-where', kit: 'any', q: 'Where are you watching from?', opts: ['Phone', 'Computer', 'TV', 'Tablet'] },
  { id: 'p-rate', kit: 'any', q: 'How\u2019s the show so far?', opts: ['🔥 Love it', '👍 Good', '😐 Okay', '💤 Not for me'] },
  { id: 'p-when', kit: 'any', q: 'When should the next show be?', opts: ['Weekday evening', 'Weekend afternoon', 'Weekend night', 'Same time next week'] },
  { id: 'p-topic', kit: 'podcast', q: 'Next episode topic?', opts: ['[topic 1]', '[topic 2]', '[topic 3]', 'Your pick in chat'] },
  { id: 'p-guest', kit: 'podcast', q: 'Do you agree with our guest?', opts: ['Yes', 'No', 'Partly', 'Still deciding'] },
  { id: 'p-song', kit: 'music', q: 'Which song next?', opts: ['[song 1]', '[song 2]', '[song 3]', 'Request in chat'] },
  { id: 'p-vibe', kit: 'music', q: 'What\u2019s the vibe?', opts: ['Slow it down', 'Keep it steady', 'Turn it up', 'Throwbacks'] },
  { id: 'p-qa', kit: 'qa', q: 'Which question first?', opts: ['[question 1]', '[question 2]', '[question 3]', 'Surprise me'] },
  { id: 'p-gamemode', kit: 'gaming', q: 'What do I play next?', opts: ['[game 1]', '[game 2]', 'Same game, harder', 'Chat picks'] },
  { id: 'p-win', kit: 'gaming', q: 'Do I win this round?', opts: ['Easy win', 'Close one', 'Nope', 'Rage quit'] },
  { id: 'p-check', kit: 'class', q: 'Quick check: does this make sense?', opts: ['Got it', 'Mostly', 'Go over it again', 'Lost me'] },
  { id: 'p-pace', kit: 'class', q: 'How\u2019s the pace?', opts: ['Too slow', 'Just right', 'Too fast'] },
  { id: 'p-movie', kit: 'watchparty', q: 'What do we watch next time?', opts: ['[pick 1]', '[pick 2]', '[pick 3]', 'Ideas in chat'] },
  { id: 'p-twist', kit: 'story', q: 'What happens next?', opts: ['[choice 1]', '[choice 2]', '[choice 3]'] },
  { id: 'p-ending', kit: 'story', q: 'How should this episode end?', opts: ['Happy ending', 'Cliffhanger', 'Big twist'] }
];

// Ready head-to-heads for the VS poll.
export var VERSUS = [
  { id: 'v-battle', kit: 'battle', a: '[Name A]', b: '[Name B]', sec: 60 },
  { id: 'v-round', kit: 'battle', a: 'Round to the left', b: 'Round to the right', sec: 30 },
  { id: 'v-songs', kit: 'music', a: '[Song A]', b: '[Song B]', sec: 60 },
  { id: 'v-teams', kit: 'gaming', a: 'Team Red', b: 'Team Blue', sec: 90 },
  { id: 'v-debate', kit: 'podcast', a: 'For', b: 'Against', sec: 120 },
  { id: 'v-thisthat', kit: 'any', a: 'This', b: 'That', sec: 30 }
];

// The kit's own templates first, then the ones that fit any show.
export function forKit(list, kitId) {
  return list.filter(function (x) { return kitId && x.kit === kitId; })
    .concat(list.filter(function (x) { return x.kit === 'any'; }))
    .concat(list.filter(function (x) { return x.kit !== 'any' && x.kit !== kitId; }));
}

// Show plans: ready-made segments (title, minutes) for each kind of show.
// Something new every few minutes keeps people watching.
export var PLANS = [
  { id: 'pl-podcast', kit: 'podcast', label: 'Podcast episode', items: [['Hello + what today is about', 3], ['Guest intro', 5], ['Main conversation', 20], ['Questions from chat', 10], ['Wrap up + next episode', 3]] },
  { id: 'pl-music', kit: 'music', label: 'Live set', items: [['Warm-up song', 5], ['Set part 1', 15], ['Requests from chat', 10], ['New song + its story', 6], ['Set part 2', 15], ['Thank you + where to find my music', 3]] },
  { id: 'pl-qa', kit: 'qa', label: 'Q&A', items: [['Hello + how it works', 2], ['Questions sent in before', 10], ['Live questions on stage', 20], ['Quick-fire round', 5], ['Wrap up', 3]] },
  { id: 'pl-gaming', kit: 'gaming', label: 'Game night', items: [['Hello + tonight\u2019s goal', 3], ['Main game', 40], ['Chat picks a challenge', 15], ['Viewer battles', 15], ['Best moments + goodnight', 5]] },
  { id: 'pl-class', kit: 'class', label: 'Workshop', items: [['Welcome + what you\u2019ll learn', 3], ['Step 1', 10], ['Step 2', 10], ['Try it yourself', 10], ['Step 3', 10], ['Questions', 10], ['Recap + replay link', 3]] },
  { id: 'pl-watch', kit: 'watchparty', label: 'Watch party', items: [['Hello + what we\u2019re watching', 5], ['Watch together', 45], ['Break: poll and chat', 5], ['Watch together', 45], ['Reactions + next pick', 10]] },
  { id: 'pl-battle', kit: 'battle', label: 'Tournament', items: [['Rules + players', 5], ['Round 1', 10], ['Round 2', 10], ['Semi-finals', 10], ['Final', 10], ['Winner + prizes', 5]] },
  { id: 'pl-story', kit: 'story', label: 'Story night', items: [['Hello + tonight\u2019s story', 3], ['Part 1', 12], ['Chat votes what happens', 3], ['Part 2', 12], ['Chat votes again', 3], ['The ending', 10], ['Talk about it', 5]] },
  { id: 'pl-any', kit: 'any', label: 'Simple show', items: [['Hello', 3], ['Main part', 25], ['Questions from chat', 10], ['Goodbye + next show', 2]] }
];
