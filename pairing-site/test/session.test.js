import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeSessionId, validatePhone, formatPairingCode, SESSION_ID_PREFIX } from '../server.js';
import { parseSessionId } from '../../lib/sessionId.js';

test('session encode -> bot parseSessionId round-trip', () => {
  const creds = {
    registered: true,
    me: { id: '254136114450:1@s.whatsapp.net', name: 'WISHBOT' },
    noiseKey: { private: { type: 'Buffer', data: [1, 2, 3] } },
    nested: { ok: true, n: 42 },
  };
  const sessionId = encodeSessionId(creds);
  assert.ok(sessionId.startsWith(SESSION_ID_PREFIX));
  assert.deepEqual(parseSessionId(sessionId), creds);
});

test('encodeSessionId rejects non-objects', () => {
  assert.throws(() => encodeSessionId(null), TypeError);
  assert.throws(() => encodeSessionId('x'), TypeError);
  assert.throws(() => encodeSessionId([1]), TypeError);
});

test('validatePhone', () => {
  assert.equal(validatePhone('254136114450'), '254136114450');
  assert.equal(validatePhone('+254 136 114 450'), '254136114450');
  assert.equal(validatePhone('0712345678'), null); // leading 0, no country code
  assert.equal(validatePhone('123'), null);
  assert.equal(validatePhone(''), null);
  assert.equal(validatePhone(null), null);
  assert.equal(validatePhone('2541361144501234'), null); // > 15 digits
});

test('formatPairingCode', () => {
  assert.equal(formatPairingCode('ABCD1234'), 'ABCD-1234');
  assert.equal(formatPairingCode('ABCD 1234'), 'ABCD-1234');
  assert.equal(formatPairingCode('ABC'), 'ABC');
});
