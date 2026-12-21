// Canonical SESSION_ID format is plain Base64-encoded JSON credentials with
// NO custom prefix. Legacy prefixed sessions below still parse so existing
// deployments keep working.
export const SESSION_ID_PREFIX = '';

const PREFIXES = [
  { value: 'OthuomaBOT:-', label: 'OthuomaBOT' },
  // Earlier WISHBOT examples used a space before ':' and a '~' before the payload.
  { value: 'OthuomaBOT :', label: 'OthuomaBOT' },
  { value: 'FOXY-BOT:', label: 'FOXY-BOT' },
  { value: 'WOLF-BOT:', label: 'WOLF-BOT' },
  // Retain the delimiter documented by one of the old deployment templates.
  { value: 'FOXY-BOT;', label: 'FOXY-BOT' },
  { value: 'WOLF-BOT;', label: 'WOLF-BOT' },
];

function parseObjectJson(text) {
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function parseBase64Object(text) {
  const compact = text.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!compact || !/^[A-Za-z0-9+/]*={0,2}$/.test(compact)) return null;
  const withoutPadding = compact.replace(/=+$/, '');
  if (withoutPadding.length % 4 === 1) return null;
  const padded = withoutPadding + '='.repeat((4 - (withoutPadding.length % 4)) % 4);

  try {
    const decoded = Buffer.from(padded, 'base64').toString('utf8');
    return parseObjectJson(decoded.trim());
  } catch {
    return null;
  }
}

function cleanInput(value) {
  let text = value.trim();
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
    text = text.slice(1, -1).trim();
  }
  return text;
}

export function getSessionIdLabel(value) {
  if (typeof value !== 'string' || !value.trim()) return 'N/A';
  const text = cleanInput(value);
  const prefix = PREFIXES.find(({ value: candidate }) => text.toLowerCase().startsWith(candidate.toLowerCase()));
  if (prefix) return prefix.label;

  const oldSeparator = text.indexOf(':~');
  if (oldSeparator > 0) return text.slice(0, oldSeparator);
  return 'Base64';
}

/**
 * Encode credentials as a canonical SESSION_ID: plain Base64-encoded JSON,
 * no custom prefix, no quotes, no spaces.
 */
export function encodeSessionId(credentials) {
  if (!credentials || typeof credentials !== 'object' || Array.isArray(credentials)) {
    throw new TypeError('Credentials must be an object');
  }
  return Buffer.from(JSON.stringify(credentials), 'utf8').toString('base64');
}

/**
 * Session IDs are Base64-encoded JSON, not encrypted tokens. The canonical
 * format has no prefix; legacy OthuomaBOT/FOXY/WOLF prefixes and raw JSON
 * payloads remain accepted for existing deployments.
 */
export function parseSessionId(value) {
  if (typeof value !== 'string') {
    throw new TypeError('Session ID must be a string');
  }

  const text = cleanInput(value);
  if (!text) throw new Error('Session ID is empty');

  const prefix = PREFIXES.find(({ value: candidate }) => text.toLowerCase().startsWith(candidate.toLowerCase()));
  let payload = prefix ? text.slice(prefix.value.length).trim() : text;
  payload = payload.replace(/^~+/, '').trim();
  if (!payload) throw new Error('Session ID is missing its payload');

  const parsed = parseObjectJson(payload) || parseBase64Object(payload);
  if (!parsed) {
    throw new Error('Session ID must contain a JSON credentials object or its Base64 encoding');
  }
  return parsed;
}
