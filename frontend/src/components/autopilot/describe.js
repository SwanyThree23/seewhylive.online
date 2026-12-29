// Plain sentences for an Autopilot rule ("When I go live → post …").
export var WHEN = [
  ['live_start', 'I go live'], ['after', 'Some minutes into the show'], ['every', 'Every few minutes'], ['viewer_join', 'Someone joins'], ['keyword', 'Chat says a word'],
  ['gift', 'A gift arrives'], ['viewers_reach', 'Viewers reach a number'], ['live_end', 'I end the show'], ['before_show', '📅 Before a scheduled show (Telegram)'], ['replay_ready', '🎬 My replay is up (Telegram)'],
];
export var DO = [
  ['chat', 'Post a chat message'], ['ai_chat', '✨ AI writes a chat message'], ['spotlight', 'Show a product'],
  ['offer', 'Start a live-only offer'], ['pin_link', 'Pin a link'], ['telegram', 'Post to my Telegram'],
  ['open_page', 'Open a web page or video for everyone'], ['shuffle_tables', 'Mix the lounge tables'], ['speak', '🔊 Say it out loud'], ['send_to_room', '➡️ Send everyone to another live room'],
  ['whisper', '🔒 Send them a private message'],
];
export var LANGS = [['en', 'English'], ['es', 'Español'], ['fr', 'Français'], ['pt', 'Português'], ['de', 'Deutsch'], ['ar', 'العربية'], ['ru', 'Русский'], ['hi', 'हिन्दी'], ['zh', '中文'], ['ja', '日本語'], ['ko', '한국어'], ['it', 'Italiano']];
export function whenText(t) {
  if (!t) return '';
  if (t.type === 'before_show') return (t.minutes >= 1440 && t.minutes % 1440 === 0 ? (t.minutes / 1440 === 1 ? 'A day' : t.minutes / 1440 + ' days') : t.minutes >= 60 && t.minutes % 60 === 0 ? (t.minutes / 60 === 1 ? 'An hour' : t.minutes / 60 + ' hours') : t.minutes + ' minutes') + ' before a scheduled show';
  if (t.type === 'replay_ready') return 'When my replay is up';
  if (t.type === 'after') return t.minutes + (t.minutes === 1 ? ' minute' : ' minutes') + ' into the show';
  if (t.type === 'every') return 'Every ' + t.minutes + ' minutes while live';
  if (t.type === 'keyword') return 'When chat says “' + t.word + '”';
  if (t.type === 'gift') return t.minCents ? 'When a gift of $' + (t.minCents / 100).toFixed(2) + '+ arrives' : 'When a gift arrives';
  if (t.type === 'viewers_reach') return 'When ' + t.count + ' people are watching';
  var m = { live_start: 'When I go live', viewer_join: 'When someone joins', live_end: 'When I end the show' };
  return m[t.type] || t.type;
}
export function doText(a, products) {
  if (!a) return '';
  if (a.type === 'chat') return 'post “' + a.text + '”' + (a.langs && a.langs.length ? ' 🌍 + ' + a.langs.join(', ').toUpperCase() : '');
  if (a.type === 'open_page') return 'open ' + (a.title || a.url) + ' for everyone';
  if (a.type === 'shuffle_tables') return 'mix the lounge tables';
  if (a.type === 'send_to_room') return 'send everyone to ' + a.to;
  if (a.type === 'speak') return 'say out loud “' + a.text + '”' + (a.langs && a.langs.length ? ' 🌍 + ' + a.langs.join(', ').toUpperCase() : '');
  if (a.type === 'ai_chat') return '✨ AI writes: ' + a.prompt;
  if (a.type === 'spotlight') { var p = (products || []).filter(function (x) { return x.id === a.linkId; })[0]; return 'show ' + (p ? p.title : 'a product') + ' (chat word ' + a.keyword + ')'; }
  if (a.type === 'offer') return 'start “' + a.text + '”' + (a.code ? ' · ' + a.code : '') + ' for ' + a.minutes + ' min';
  if (a.type === 'pin_link') return 'pin ' + (a.title || a.url);
  if (a.type === 'whisper') return 'privately send them “' + a.text + '”' + (a.url ? ' + link' : '');
  if (a.type === 'telegram') return 'post to Telegram' + (a.photoId ? ' with a photo' : '') + ': “' + a.text + '”';
  return a.type;
}
