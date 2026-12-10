'use strict';

// Stream keys of a creator's saved destinations (Postgres stream_destinations,
// managed from the Multistream page via /api/rtmp/destinations). Keys are
// stored AES-256-GCM encrypted with ENCRYPTION_KEY as "iv:tag:ciphertext"
// (hex) and only ever decrypted server-side, right before FFmpeg needs them.

var crypto = require('crypto');

function keyBuf() {
  var k = process.env.ENCRYPTION_KEY;
  if (!k || k.length < 32) throw new Error('destinationKeys: ENCRYPTION_KEY is missing or too short (needs >= 32 chars)');
  return Buffer.from(k.slice(0, 32));
}

function encryptKey(plainKey) {
  var iv = crypto.randomBytes(12);
  var cipher = crypto.createCipheriv('aes-256-gcm', keyBuf(), iv);
  var encrypted = Buffer.concat([cipher.update(plainKey, 'utf8'), cipher.final()]);
  return iv.toString('hex') + ':' + cipher.getAuthTag().toString('hex') + ':' + encrypted.toString('hex');
}

function decryptKey(stored) {
  var parts = String(stored).split(':');
  if (parts.length !== 3) throw new Error('decryptKey: unexpected stored format');
  var decipher = crypto.createDecipheriv('aes-256-gcm', keyBuf(), Buffer.from(parts[0], 'hex'));
  decipher.setAuthTag(Buffer.from(parts[1], 'hex'));
  return Buffer.concat([decipher.update(Buffer.from(parts[2], 'hex')), decipher.final()]).toString('utf8');
}

var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The caller's own saved destination, decrypted: { url, key, enabled, label }
// or null (not theirs, not found, no key, or undecryptable).
async function resolve(db, userId, destId) {
  if (!userId || !UUID_RE.test(String(destId || ''))) return null;
  var r = await db.query(
    'SELECT platform, label, rtmp_url, stream_key_encrypted, is_enabled FROM stream_destinations WHERE id = $1 AND user_id = $2',
    [destId, userId]);
  var row = r && r.rows && r.rows[0];
  if (!row || !row.stream_key_encrypted || !row.rtmp_url) return null;
  var key;
  try { key = decryptKey(row.stream_key_encrypted); } catch (e) { return null; }
  if (!key) return null;
  return { url: row.rtmp_url, key: key, enabled: row.is_enabled !== false, label: row.label || row.platform || 'custom' };
}

module.exports = { encryptKey: encryptKey, decryptKey: decryptKey, resolve: resolve };
