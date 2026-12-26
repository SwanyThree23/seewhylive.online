'use strict';
// scripts/secret-scan.cjs: CI fails when a real-looking key or .env is committed.
// Fake keys are built at run time so this file doesn't trip the scan itself.
var test = require('node:test');
var assert = require('node:assert');
var fs = require('fs');
var os = require('os');
var path = require('path');
var cp = require('child_process');
var SCRIPT = path.join(__dirname, '..', '..', 'scripts', 'secret-scan.cjs');
var scan = require(SCRIPT);

function rep(c, n) { return new Array(n + 1).join(c); }
var FAKES = {
  'OpenRouter key': 'sk-or-' + 'v1-' + rep('a1', 32),
  'OpenAI key': 'sk-' + 'proj-' + rep('Ab3_', 10) + 'T3Blbk' + 'FJ' + rep('xY9', 8),
  'ElevenLabs key': 'sk' + '_' + rep('0f', 24),
  'Resend key': 're' + '_AbCd1234_' + rep('Q', 24),
  'Stripe live key': 'sk' + '_live_' + rep('9z', 12),
  'Stripe webhook secret': 'wh' + 'sec_' + rep('k', 32),
  'GitHub token': 'gh' + 'p_' + rep('A1', 18),
  'AWS access key': 'AK' + 'IA' + rep('Z', 16),
  'Private key': '-----BEGIN ' + 'RSA PRIVATE KEY-----',
};

test('finds each kind of key and reports kind and line, never the value', function() {
  Object.keys(FAKES).forEach(function(kind) {
    var hits = scan.scanText('x.js', 'line one\nvar k = "' + FAKES[kind] + '";\n');
    assert.ok(hits.some(function(h) { return h.kind === kind && h.line === 2; }), kind + ' found');
    assert.ok(JSON.stringify(hits).indexOf(FAKES[kind]) === -1, kind + ' value not in the report');
  });
});

test('Supabase service-role token is caught; the public anon token is not', function() {
  function jwt(role) { return 'eyJhbGciOiJIUzI1NiJ9.' + Buffer.from(JSON.stringify({ role: role, iss: 'supabase', pad: rep('x', 20) })).toString('base64url') + '.' + rep('s', 43); }
  assert.strictEqual(scan.scanText('a.js', jwt('service_role'))[0].kind, 'Supabase service-role key');
  assert.strictEqual(scan.scanText('a.js', jwt('anon')).length, 0);
});

test('placeholders and short test values pass; secret-scan:allow skips a line', function() {
  var ok = ['sk-test', 'sk-or-xxx', 'OPENAI_API_KEY=sk-...', 're_…', 'sk_live_', 'Bearer sk-server-secret', 'AKIA-docs-example'];
  assert.deepStrictEqual(scan.scanText('a.js', ok.join('\n')), []);
  assert.deepStrictEqual(scan.scanText('a.js', 'k = "' + FAKES['GitHub token'] + '" // secret-scan:allow'), []);
});

test('.env files are refused, .env.example is fine', function() {
  assert.ok(scan.envFile('server/.env') && scan.envFile('.env.production'));
  assert.ok(!scan.envFile('.env.example') && !scan.envFile('server/.env.sample') && !scan.envFile('env.js'));
});

test('command line: exit 1 with file:line annotations, exit 0 when clean; built bundles scanned', function() {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ss-'));
  fs.mkdirSync(path.join(dir, 'assets'));
  fs.writeFileSync(path.join(dir, 'clean.js'), 'var a = 1;\n');
  fs.writeFileSync(path.join(dir, 'assets', 'index-abc.js'), rep('var q=1;', 1000) + 'var k="' + FAKES['Stripe live key'] + '";' + rep('var r=2;', 1000));
  var clean = cp.spawnSync('node', [SCRIPT, 'clean.js'], { cwd: dir, encoding: 'utf8' });
  assert.strictEqual(clean.status, 0);
  var bad = cp.spawnSync('node', [SCRIPT, 'clean.js', 'assets/index-abc.js'], { cwd: dir, encoding: 'utf8' });
  assert.strictEqual(bad.status, 1);
  assert.match(bad.stdout, /::error file=assets\/index-abc\.js,line=\d+::Stripe live key committed/);
  assert.ok(bad.stdout.indexOf(FAKES['Stripe live key']) === -1);
});

test('the repository itself is clean and CI runs the scan', function() {
  var root = path.join(__dirname, '..', '..');
  var r = cp.spawnSync('node', [SCRIPT], { cwd: root, encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stdout);
  assert.match(fs.readFileSync(path.join(root, '.github', 'workflows', 'ci.yml'), 'utf8'), /node scripts\/secret-scan\.cjs/);
});
