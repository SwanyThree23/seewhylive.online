// Plain sentences for an Autopilot rule ("When I go live → post …").
export var WHEN = [
  ['live_start', 'I go live'], ['every', 'Every few minutes'], ['viewer_join', 'Someone joins'], ['keyword', 'Chat says a word'],
  ['gift', 'A gift arrives'], ['viewers_reach', 'Viewers reach a number'], ['live_end', 'I end the show'],
];
export var DO = [
  ['chat', 'Post a chat message'], ['ai_chat', '✨ AI writes a chat message'], ['spotlight', 'Show a product'],
  ['offer', 'Start a live-only offer'], ['pin_link', 'Pin a link'], ['telegram', 'Post to my Telegram'],
];
export function whenText(t) {
  if (!t) return '';
  if (t.type === 'every') return 'Every ' + t.minutes + ' minutes while live';
  if (t.type === 'keyword') return 'When chat says “' + t.word + '”';
  if (t.type === 'gift') return t.minCents ? 'When a gift of $' + (t.minCents / 100).toFixed(2) + '+ arrives' : 'When a gift arrives';
  if (t.type === 'viewers_reach') return 'When ' + t.count + ' people are watching';
  var m = { live_start: 'When I go live', viewer_join: 'When someone joins', live_end: 'When I end the show' };
  return m[t.type] || t.type;
}
export function doText(a, products) {
  if (!a) return '';
  if (a.type === 'chat') return 'post “' + a.text + '”';
  if (a.type === 'ai_chat') return '✨ AI writes: ' + a.prompt;
  if (a.type === 'spotlight') { var p = (products || []).filter(function (x) { return x.id === a.linkId; })[0]; return 'show ' + (p ? p.title : 'a product') + ' (chat word ' + a.keyword + ')'; }
  if (a.type === 'offer') return 'start “' + a.text + '”' + (a.code ? ' · ' + a.code : '') + ' for ' + a.minutes + ' min';
  if (a.type === 'pin_link') return 'pin ' + (a.title || a.url);
  if (a.type === 'telegram') return 'post to Telegram: “' + a.text + '”';
  return a.type;
}
