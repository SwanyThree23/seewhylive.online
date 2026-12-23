'use strict';

// Help assistant: explains how to do things in SeeWhyLIVE and points at the
// right button. It never acts for the user. The model may only pick a topic
// from this catalog, so it can't invent buttons or highlight arbitrary elements.

var TOPICS = [
  { id: 'go_live', title: 'Go live',
    keywords: ['go live', 'start stream', 'start a stream', 'broadcast', 'stream now', 'start live'],
    answer: 'Tap the red GO LIVE button in the middle of the bottom bar. Pick your title and camera, then start.',
    targets: ['nav-room'] },
  { id: 'discover', title: 'Find live rooms',
    keywords: ['discover', 'find', 'watch', 'browse', 'live rooms', 'who is live', 'explore'],
    answer: 'Open DISCOVER in the bottom bar to see who is live right now and who is on stage.',
    targets: ['nav-discover'] },
  { id: 'replays', title: 'Watch replays and Moments',
    keywords: ['replay', 'vod', 'past stream', 'recording', 'moments', 'clip', 'rewatch'],
    answer: 'Open MORE, then Replays (under Grow). Replays have a timeline that shows the busiest parts, and Clips plays the highlights.',
    targets: ['nav-replay', 'nav-__more__'] },
  { id: 'sellreplay', title: 'Sell a replay',
    keywords: ['sell replay', 'selling replay', 'sell a replay', 'sell my replay', 'sell replays', 'sell the show', 'sell my show', 'allow selling', 'replay for sale', 'paid replay', 'charge for replay'],
    answer: 'In your live room open 📡 and tap Record under Sellable replay. After the show, open EARN, then Sell replays, set a price and put it on sale. Everyone who was on stage has to tap Allow selling first.',
    targets: ['nav-replaysales', 'nav-__more__'] },
  { id: 'sellsong', title: 'Sell a song or episode',
    keywords: ['sell my song', 'sell a song', 'sell songs', 'sell music', 'sell mp3', 'sell my music', 'sell an episode', 'sell episodes', 'release a song', 'mini drama'],
    answer: 'Open MORE, then Remix Studio (under Create). Pick a show, make a Song or a Mini drama, then tap Put it up for sale. You keep 90%. Fans hear a 30-second preview first.',
    targets: ['nav-remix', 'nav-__more__'] },
  { id: 'tickets', title: 'Charge for entry (tickets)',
    keywords: ['ticket', 'sell tickets', 'charge', 'charge viewers', 'charge people', 'paid entry', 'paywall', 'charge entry', 'charge for my live', 'pay to watch', 'ppv', 'pay per view'],
    answer: 'In your live room tap 🔒 Private, then turn on 💰 Paid Entry and set a price. Viewers pay once to get in, on any device.',
    targets: [] },
  { id: 'merch', title: 'Sell merch',
    keywords: ['merch', 'sell merch', 'shirts', 'merchandise', 'store', 'shop'],
    answer: 'Open MORE, then Merch (under Earn) to add products fans can buy during your live.',
    targets: ['nav-merch', 'nav-__more__'] },
  { id: 'remix', title: 'Turn a show into a podcast, song or posts',
    keywords: ['podcast', 'remix', 'transcript', 'show notes', 'notebook', 'summary of my show', 'turn my show', 'ai podcast', 'clean transcript'],
    answer: 'Open MORE, then Remix Studio. Your shows are transcribed automatically; pick one to make a podcast, a song, a mini drama, notes or posts. Notebooks let you ask questions across several shows.',
    targets: ['nav-remix', 'nav-__more__'] },
  { id: 'aura', title: 'AURA, the AI co-host',
    keywords: ['aura', 'ai cohost', 'ai co-host', 'co host ai', 'personality', 'hype mode'],
    answer: 'Open MORE, then AURA (under Play). Pick a personality (Hype, Sassy, Calm, Kind) and tap Hear it. Turn on Voice to hear AURA\'s room lines on your device.',
    targets: ['nav-aura', 'nav-__more__'] },
  { id: 'templates', title: 'Start from a template',
    keywords: ['template', 'templates', 'starter', 'kit', 'example show', 'format'],
    answer: 'Open MORE, then Templates (under Create). Pick a show kit and it sets up the tools, polls and posts for that kind of show.',
    targets: ['nav-templates', 'nav-__more__'] },
  { id: 'multistream', title: 'Stream to other sites too',
    keywords: ['multistream', 'youtube', 'twitch', 'restream', 'simulcast', 'other platforms', 'rtmp out'],
    answer: 'Open MORE, then Multistream (under Grow) to send your live to other sites at the same time. Guests can also send to their own channels from 📡 in the room.',
    targets: ['nav-fanout', 'nav-__more__'] },
  { id: 'obs', title: 'Go live from OBS',
    keywords: ['obs', 'stream key', 'rtmp', 'encoder', 'streamlabs', 'ingest'],
    answer: 'Open MORE, then Stream keys (under Account). Copy the server URL and key into OBS, start streaming, and your room picks it up. Never share your key.',
    targets: ['nav-keys', 'nav-__more__'] },
  { id: 'newsletter', title: 'Send a newsletter',
    keywords: ['newsletter', 'email my fans', 'email list', 'subscribers email', 'mailing list'],
    answer: 'Open MORE, then Newsletter (under Grow). Write or pick a template and send it to fans who signed up. You never see their emails.',
    targets: ['nav-newsletter', 'nav-__more__'] },
  { id: 'earn', title: 'Earnings and payouts',
    keywords: ['earn', 'money', 'payout', 'tips', 'gifts', 'withdraw', 'cash out', 'monetize'],
    answer: 'Open EARN in the bottom bar to see tips, gifts and payouts.',
    targets: ['nav-money'] },
  { id: 'profile', title: 'Edit your profile',
    keywords: ['profile', 'avatar', 'bio', 'username', 'display name', 'photo'],
    answer: 'Open PROFILE in the bottom bar to change your photo, name and bio.',
    targets: ['nav-profile'] },
  { id: 'schedule', title: 'Schedule a live',
    keywords: ['schedule', 'plan a stream', 'later', 'upcoming', 'calendar'],
    answer: 'Open MORE, then SCHEDULE, to set a time for an upcoming live.',
    targets: ['nav-schedule', 'nav-__more__'] },
  { id: 'settings', title: 'Settings',
    keywords: ['settings', 'notifications', 'password', 'account', 'privacy', 'preferences'],
    answer: 'Open MORE, then SETTINGS.',
    targets: ['nav-settings', 'nav-__more__'] },
  { id: 'mute', title: 'Mute or unmute your mic',
    keywords: ['mute', 'unmute', 'mic', 'microphone', 'audio off', 'cant hear', "can't hear"],
    answer: 'In a room, tap Mute in the control bar. Tap it again to unmute.',
    targets: ['room-mute'] },
  { id: 'camera', title: 'Turn your camera on or off',
    keywords: ['camera', 'cam', 'video off', 'turn off video', 'webcam'],
    answer: 'In a room, tap the camera button in the control bar.',
    targets: ['room-camera'] },
  { id: 'devices', title: 'Switch mic or camera',
    keywords: ['device', 'switch mic', 'switch camera', 'headset', 'bluetooth', 'external mic'],
    answer: 'In a room, tap Devices to pick a different mic or camera.',
    targets: ['room-devices'] },
  { id: 'hand', title: 'Ask to join the stage',
    keywords: ['raise hand', 'hand', 'join stage', 'get on stage', 'speak', 'request to speak', 'co-host'],
    answer: 'In a room, tap Hand. The host sees your request and can bring you on stage.',
    targets: ['room-hand'] },
  { id: 'screen', title: 'Share your screen',
    keywords: ['screen share', 'share screen', 'share my screen', 'present'],
    answer: 'In a room, tap Screen. Tap Stop to end sharing.',
    targets: ['room-screen'] },
  { id: 'chat', title: 'Open chat',
    keywords: ['chat', 'comment', 'message the room', 'talk in chat'],
    answer: 'In a room, tap Chat in the control bar.',
    targets: ['room-chat'] },
  { id: 'voice', title: 'Change your voice',
    keywords: ['voice changer', 'voice effect', 'change my voice', 'robot voice', 'deep voice', 'pitch'],
    answer: 'In a room, tap VOICE in the control bar and pick an effect. Use Monitor to hear yourself first.',
    targets: ['room-voice'] }
];

var TARGET_RE = /^(nav|room)-[a-z_]{2,20}$/;
var BY_ID = {};
TOPICS.forEach(function(t) { BY_ID[t.id] = t; });

function cleanQuestion(q) {
  if (typeof q !== 'string') return '';
  return q.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
}

// Keyword match, used without an AI key and as a fallback.
function matchTopic(question) {
  var q = ' ' + cleanQuestion(question).toLowerCase().replace(/[^a-z0-9' ]/g, ' ') + ' ';
  var best = null, bestScore = 0;
  TOPICS.forEach(function(t) {
    var score = 0;
    t.keywords.forEach(function(k) {
      if (q.indexOf(' ' + k + ' ') !== -1 || q.indexOf(' ' + k + 's ') !== -1 ||
          (k.indexOf(' ') !== -1 && q.indexOf(k) !== -1)) score += k.length;
    });
    if (score > bestScore) { bestScore = score; best = t; }
  });
  return best;
}

function systemPrompt() {
  var lines = TOPICS.map(function(t) { return '- ' + t.id + ': ' + t.title + '. ' + t.answer; });
  return 'You are the in-app help guide for SeeWhyLIVE, a live streaming app. ' +
    'You only explain how to do things; you cannot take actions, change settings, or see the user\'s account. ' +
    'Answer in at most 2 short sentences, using only the facts below. If the answer is not covered, say you are not sure and suggest MORE > TIPS. ' +
    'Reply with JSON only: {"answer": string, "topic": one topic id or null}.\n\nTopics:\n' + lines.join('\n');
}

function shape(topic, answer, source) {
  return {
    answer: answer,
    topic: topic ? topic.id : null,
    title: topic ? topic.title : null,
    targets: topic ? topic.targets.filter(function(x) { return TARGET_RE.test(x); }) : [],
    source: source
  };
}

function fallback(question) {
  var t = matchTopic(question);
  if (!t) return shape(null, 'I\'m not sure about that one. Try MORE > TIPS, or ask about going live, replays, your mic or the stage.', 'match');
  return shape(t, t.answer, 'match');
}

// Parse the model's reply. Only catalog topic ids are accepted.
function parseReply(text, question) {
  var m = typeof text === 'string' ? text.match(/\{[\s\S]*\}/) : null;
  if (!m) return fallback(question);
  var obj;
  try { obj = JSON.parse(m[0]); } catch (e) { return fallback(question); }
  var answer = typeof obj.answer === 'string' ? obj.answer.replace(/[<>]/g, '').trim().slice(0, 400) : '';
  var topic = typeof obj.topic === 'string' && Object.prototype.hasOwnProperty.call(BY_ID, obj.topic) ? BY_ID[obj.topic] : null;
  if (!answer) return topic ? shape(topic, topic.answer, 'ai') : fallback(question);
  return shape(topic, answer, 'ai');
}

module.exports = {
  TOPICS: TOPICS,
  cleanQuestion: cleanQuestion,
  matchTopic: matchTopic,
  systemPrompt: systemPrompt,
  parseReply: parseReply,
  fallback: fallback
};
