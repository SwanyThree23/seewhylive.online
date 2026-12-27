// Parse a "Comic storyboard" remix (server/lib/showRemix.js KINDS.storyboard)
// into { title, panels: [{ n, scene, caption, dialogue, prompt }] }.
export function parseStoryboard(text) {
  var out = { title: '', panels: [] };
  var cur = null;
  String(text || '').split('\n').forEach(function(raw) {
    var l = raw.replace(/\*\*|__/g, '').replace(/^\s*[*_]+|[*_]+\s*$/g, '').trim(); // markdown bold, e.g. **Picture prompt:**
    var m;
    if ((m = /^title\s*:\s*(.+)$/i.exec(l)) && !out.panels.length) { out.title = m[1].trim(); return; }
    if ((m = /^#*\s*panel\s*(\d+)/i.exec(l))) { cur = { n: parseInt(m[1], 10), scene: '', caption: '', dialogue: '', prompt: '' }; out.panels.push(cur); return; }
    if (!cur) return;
    if ((m = /^scene\s*:\s*(.*)$/i.exec(l))) cur.scene = m[1].trim();
    else if ((m = /^caption\s*:\s*(.*)$/i.exec(l))) cur.caption = /^none\.?$/i.test(m[1].trim()) ? '' : m[1].trim();
    else if ((m = /^dialogue\s*:\s*(.*)$/i.exec(l))) cur.dialogue = /^none\.?$/i.test(m[1].trim()) ? '' : m[1].trim();
    else if ((m = /^picture prompt\s*:\s*(.*)$/i.exec(l))) cur.prompt = m[1].trim();
    else if (l && cur.dialogue && !/^#/.test(l)) cur.dialogue += '\n' + l;
  });
  return out;
}
