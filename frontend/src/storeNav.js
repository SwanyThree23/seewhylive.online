// Store app navigation: four bottom tabs, each with its own stack of
// screens. Pure functions; App.jsx keeps the state and mirrors it into
// browser history (?tab=…), so the system back button walks it too.
//
//   go(state, tab)      open a screen: it joins the stack of the bottom tab
//                       that owns it (switching bottom tab if needed)
//   select(state, root) tap a bottom tab: switch to its stack as it was;
//                       tapping the current one resets it to its root
//   back(state)         pop the current stack (root stays)
//   top(state)          the screen to show

export var ROOTS = ['discover', 'room', 'money', 'profile'];

// Which bottom tab a screen belongs to, by its section (design/navGroups.js).
var GROUP_OWNER = { create: 'room', grow: 'discover', play: 'discover', earn: 'money', account: 'profile' };

export function ownerOf(tab, groupOf) {
  if (ROOTS.indexOf(tab) >= 0) return tab;
  var g = groupOf ? groupOf(tab) : null;
  return (g && GROUP_OWNER[g.id]) || 'discover';
}

export function initial(tab, groupOf) {
  var stacks = { discover: ['discover'], room: ['room'], money: ['money'], profile: ['profile'] };
  var cur = ownerOf(tab, groupOf);
  if (tab && tab !== cur) stacks[cur] = [cur, tab];
  return { current: cur, stacks: stacks };
}

function copy(s) {
  var st = {};
  Object.keys(s.stacks).forEach(function(k) { st[k] = s.stacks[k].slice(); });
  return { current: s.current, stacks: st };
}

export function top(s) {
  var st = s.stacks[s.current];
  return st[st.length - 1];
}

export function depth(s) { return s.stacks[s.current].length; }

export function go(s, tab, groupOf) {
  if (!tab) return s;
  var n = copy(s);
  var b = ownerOf(tab, groupOf);
  n.current = b;
  var st = n.stacks[b];
  if (tab === b) { n.stacks[b] = [b]; return n; }
  var at = st.indexOf(tab);
  if (at >= 0) n.stacks[b] = st.slice(0, at + 1);   // already in this stack: go back to it
  else st.push(tab);
  if (n.stacks[b].length > 20) n.stacks[b] = [b].concat(n.stacks[b].slice(-19));
  return n;
}

export function select(s, root) {
  if (ROOTS.indexOf(root) < 0) return s;
  var n = copy(s);
  if (n.current === root) n.stacks[root] = [root];
  n.current = root;
  return n;
}

export function back(s) {
  var n = copy(s);
  var st = n.stacks[n.current];
  if (st.length > 1) st.pop();
  return n;
}

export function key(s) { return s.current + ':' + s.stacks[s.current].join('>'); }

// The address bar for a screen: ?tab=… on top of the page's other params.
export function urlFor(tab, loc) {
  var l = loc || window.location;
  var p = new URLSearchParams(l.search || '');
  if (tab === 'room') p.delete('tab'); else p.set('tab', tab);
  var q = p.toString();
  return (l.pathname || '/') + (q ? '?' + q : '');
}
