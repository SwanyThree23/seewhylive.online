#!/usr/bin/env node
'use strict';
// Secret scan: fails when a real-looking key or a .env file is committed.
//
//   node scripts/secret-scan.cjs            # every tracked file (CI runs this)
//   node scripts/secret-scan.cjs FILE...    # just these files
//
// Prints file:line and the kind of key, never the value itself.
// A line that must hold a key-shaped test value can end with a
// "secret-scan:allow" comment.
// Exit codes: 0 clean, 1 found something.

var fs = require('fs');
var path = require('path');
var cp = require('child_process');

var RULES = [
  ['OpenRouter key', /\bsk-or-v1-[a-f0-9]{48,}\b/],
  ['Anthropic key', /\bsk-ant-(?:api|admin)\d{2}-[A-Za-z0-9_-]{40,}/],
  ['OpenAI key', /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}T3BlbkFJ[A-Za-z0-9_-]{20,}/],
  ['OpenAI key', /\bsk-proj-[A-Za-z0-9_-]{80,}/],
  ['ElevenLabs key', /\bsk_[a-f0-9]{48}\b/],
  ['Resend key', /\bre_[A-Za-z0-9]{8}_[A-Za-z0-9]{24}\b/],
  ['Stripe live key', /\b(?:sk|rk)_live_[A-Za-z0-9]{20,}/],
  ['Stripe webhook secret', /\bwhsec_[A-Za-z0-9]{32,}/],
  ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/],
  ['AWS access key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{20,}/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['Private key', /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY( BLOCK)?-----/],
];
// A Supabase service-role token is a JWT whose payload says role "service_role".
var JWT = /\beyJ[A-Za-z0-9_-]{10,}\.(eyJ[A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{20,}/g;

var SKIP_DIRS = /(^|\/)(node_modules|dist|\.git)\//;
var SKIP_EXT = /\.(png|jpe?g|gif|webp|ico|svg|mp3|mp4|wav|webm|woff2?|ttf|otf|pdf|zip|gz|lock|map)$/i;
// Built bundles checked in for hosting: one huge line, so split on ';' to scan
// them (a key put in a VITE_ setting would land here).
var BUILT = /^(frontend\/assets|assets|dist)\//;

function envFile(f) {
  var b = path.basename(f);
  return /^\.env(\..+)?$/.test(b) && !/\.(example|sample|template)$/.test(b);
}

function scanText(file, text) {
  var found = [];
  var lines = text.split('\n');
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    if (line.length > 5000 || /secret-scan:allow/.test(line)) continue;
    for (var r = 0; r < RULES.length; r++) {
      if (RULES[r][1].test(line)) found.push({ file: file, line: i + 1, kind: RULES[r][0] });
    }
    var m;
    JWT.lastIndex = 0;
    while ((m = JWT.exec(line))) {
      try {
        var payload = JSON.parse(Buffer.from(m[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
        if (payload && payload.role === 'service_role') found.push({ file: file, line: i + 1, kind: 'Supabase service-role key' });
      } catch (e) { /* not a JWT */ }
    }
  }
  return found;
}

function scanFiles(root, files) {
  var found = [];
  files.forEach(function(f) {
    if (SKIP_DIRS.test(f.replace(/^dist\//, '')) || SKIP_EXT.test(f)) return;
    if (envFile(f)) { found.push({ file: f, line: 0, kind: '.env file (keep it out of git; use .env.example)' }); return; }
    var buf;
    try { buf = fs.readFileSync(path.join(root, f)); } catch (e) { return; }
    if (buf.length > 2 * 1024 * 1024 || buf.indexOf(0) !== -1) return; // big or binary
    var text = buf.toString('utf8');
    found = found.concat(scanText(f, BUILT.test(f) ? text.replace(/;/g, ';\n') : text));
  });
  return found;
}

function main(argv) {
  var root = process.cwd();
  var files = argv.length ? argv : cp.execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean);
  var found = scanFiles(root, files);
  if (!found.length) { console.log('secret-scan: no keys found in ' + files.length + ' files'); return 0; }
  found.forEach(function(x) { console.log('::error file=' + x.file + (x.line ? ',line=' + x.line : '') + '::' + x.kind + ' committed. Remove it, and replace (rotate) the key at the provider.'); });
  console.log('secret-scan: ' + found.length + ' problem(s). Values are not printed.');
  return 1;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { scanText: scanText, scanFiles: scanFiles, envFile: envFile };
