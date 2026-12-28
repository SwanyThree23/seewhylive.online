// One list of places to share a link, used by every share row in both apps.
// This file is kept identical in frontend/src/shareCatalog.js and
// src/lib/shareCatalog.js (a server test checks they match).
//
// How each target opens (see targetAction):
//   web    – a public share link that works everywhere (opens a small window)
//   app    – the app's own link: opens the app on phones; on computers we
//            copy the message (and open the web version when there is one)
//   native – no share link exists (Signal, Snapchat, Discord, Instagram,
//            TikTok): on phones the system share sheet lists the app; on
//            computers we copy the message, then open the site if it has one
//   copy   – just copy the message
// phoneOnly targets (text message) are hidden on computers.
// primary targets show first; the rest sit behind "More apps".

var E = encodeURIComponent;

// ctx: { url, text, message, subject }
//   text: the lead line ("I'm live on SeeWhy LIVE: Friday jam")
//   message: the full message with the link, for apps that take one text field
export function buildShareTargets(ctx) {
  var url = String(ctx.url || ''), text = String(ctx.text || ''), msg = String(ctx.message || (text + ' ' + url).trim());
  var subject = String(ctx.subject || text);
  return [
    { id: 'x', label: 'X', kind: 'web', primary: true, href: 'https://x.com/intent/post?text=' + E(text) + '&url=' + E(url) },
    { id: 'whatsapp', label: 'WhatsApp', kind: 'web', primary: true, href: 'https://wa.me/?text=' + E(msg) },
    { id: 'telegram', label: 'Telegram', kind: 'web', primary: true, href: 'https://t.me/share/url?url=' + E(url) + '&text=' + E(text) },
    { id: 'signal', label: 'Signal', kind: 'native', primary: true, copy: msg, hint: 'Paste it in a Signal chat' },
    { id: 'facebook', label: 'Facebook', kind: 'web', primary: true, href: 'https://www.facebook.com/sharer/sharer.php?u=' + E(url) },
    { id: 'messenger', label: 'Messenger', kind: 'app', primary: true, app: 'fb-messenger://share/?link=' + E(url), site: 'https://www.messenger.com/', copy: msg },
    { id: 'instagram', label: 'Instagram', kind: 'native', site: 'https://www.instagram.com/', copy: msg },
    { id: 'tiktok', label: 'TikTok', kind: 'native', site: 'https://www.tiktok.com/messages', copy: msg },
    { id: 'threads', label: 'Threads', kind: 'web', href: 'https://www.threads.net/intent/post?text=' + E(msg) },
    { id: 'bluesky', label: 'Bluesky', kind: 'web', href: 'https://bsky.app/intent/compose?text=' + E(msg) },
    { id: 'reddit', label: 'Reddit', kind: 'web', href: 'https://www.reddit.com/submit?url=' + E(url) + '&title=' + E(text) },
    { id: 'linkedin', label: 'LinkedIn', kind: 'web', href: 'https://www.linkedin.com/sharing/share-offsite/?url=' + E(url) },
    { id: 'line', label: 'LINE', kind: 'web', href: 'https://social-plugins.line.me/lineit/share?url=' + E(url) + '&text=' + E(text) },
    { id: 'viber', label: 'Viber', kind: 'app', app: 'viber://forward?text=' + E(msg), copy: msg, hint: 'Paste it in a Viber chat' },
    { id: 'discord', label: 'Discord', kind: 'native', site: 'https://discord.com/channels/@me', copy: msg },
    { id: 'snapchat', label: 'Snapchat', kind: 'native', site: 'https://web.snapchat.com/', copy: msg },
    { id: 'email', label: 'Email', kind: 'web', mail: true, href: 'mailto:?subject=' + E(subject) + '&body=' + E(msg) },
    { id: 'sms', label: 'Text message', kind: 'app', phoneOnly: true, app: 'sms:?&body=' + E(msg), copy: msg },
    { id: 'dm', label: 'Copy for DM', kind: 'copy', copy: msg },
  ];
}

// Which targets to show on this device.
export function visibleTargets(list, opts) {
  var phone = !!(opts && opts.isPhone);
  return list.filter(function (t) { return phone || !t.phoneOnly; });
}

// What a tap does: 'open' (window for href), 'go' (same tab: mailto/app link),
// 'native' (system share sheet), 'copy-open' (copy, then open t.site), 'copy'.
export function targetAction(t, opts) {
  var phone = !!(opts && opts.isPhone), native = !!(opts && opts.canNativeShare);
  if (t.mail) return 'go';
  if (t.href) return 'open';
  if (t.kind === 'app' && phone && t.app) return 'go';
  if (t.kind === 'native' && phone && native) return 'native';
  return t.site ? 'copy-open' : 'copy';
}

// The plain note shown after a copy ("✓ Copied: paste it in a Signal chat").
export function copiedNote(t) {
  if (t.hint) return '✓ Copied. ' + t.hint;
  if (t.site) return '✓ Copied. Paste it in ' + t.label;
  return '✓ Caption copied';
}

export function isPhoneUA(ua) {
  return /mobi|android|iphone|ipad/i.test(String(ua || ''));
}
