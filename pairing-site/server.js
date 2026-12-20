// WISHBOT pairing site — standalone server (zero-dependency page/API layer).
//
// Pairing code + QR login for the WISHBOT WhatsApp bot. On success the
// SESSION_ID is sent by WhatsApp ONLY to the number that paired (so when
// the owner pairs their own number, it lands on the owner's number), and
// is also shown once on this site to the person who paired, as a backup.
//
// The page/API run on node:http alone. wolfsocket/pino/qrcode are lazy
// imported only when a pairing attempt starts, so the site serves even
// before `npm install` has run.

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { getBannerBuffer } from './lib/banner.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');

export const SESSION_ID_PREFIX = 'OthuomaBOT:-';
export const OWNER_NUMBER = (process.env.OWNER_NUMBER || '254136114450').replace(/\D/g, '');
export const SITE_NAME = process.env.SITE_NAME || 'WISHBOT';
const ATTEMPT_TTL_MS = 3 * 60 * 1000; // pairing codes live ~3 minutes
const RECORD_KEEP_MS = 5 * 60 * 1000; // keep terminal status readable briefly
const CODE_WAIT_MS = 35 * 1000; // how long POST waits for code/QR before 202

export function validatePhone(input) {
  const phone = String(input ?? '').replace(/\D/g, '');
  if (phone.length < 7 || phone.length > 15) return null;
  if (/^0/.test(phone)) return null; // needs country code, no leading 0
  return phone;
}

export function encodeSessionId(creds) {
  if (!creds || typeof creds !== 'object' || Array.isArray(creds)) {
    throw new TypeError('creds must be a JSON object');
  }
  return SESSION_ID_PREFIX + Buffer.from(JSON.stringify(creds), 'utf8').toString('base64');
}

export function formatPairingCode(code) {
  const clean = String(code ?? '').replace(/\s+/g, '');
  return clean.length === 8 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
}

function sessionMessage(sessionId) {
  return [
    '🤖 *WISHBOT — your SESSION_ID*',
    '',
    'You just paired this number with WISHBOT. Here is your session ID:',
    '',
    sessionId,
    '',
    '*How to use it:* set it as an environment variable on your host, exactly like this (no quotes, no spaces):',
    '',
    `SESSION_ID=${sessionId}`,
    '',
    'Then restart/redeploy the bot.',
    '',
    '⚠️ *Keep it secret.* Anyone with this ID can take over this WhatsApp session. Never share it, never commit it to GitHub.',
    '',
    `Need help? Owner: +${OWNER_NUMBER}`,
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Pairing attempts
// ---------------------------------------------------------------------------

const attempts = new Map(); // id -> attempt
const activeByPhone = new Map(); // phone -> id
const rateHits = new Map(); // key -> [timestamps]

function rateLimited(key, limit, windowMs = 10 * 60 * 1000) {
  const now = Date.now();
  const hits = (rateHits.get(key) || []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    rateHits.set(key, hits);
    return true;
  }
  hits.push(now);
  rateHits.set(key, hits);
  return false;
}

function publicStatus(attempt) {
  const out = {
    id: attempt.id,
    mode: attempt.mode,
    status: attempt.status,
    expiresAt: attempt.expiresAt,
    messageSent: attempt.messageSent,
  };
  if (attempt.code) out.code = attempt.code;
  if (attempt.status === 'qr' && attempt.qrDataUrl) out.qr = attempt.qrDataUrl;
  if (attempt.error) out.error = attempt.error;
  // Reveal the session ID on the site exactly once, to whoever holds the
  // unguessable attempt id (the person who paired). The WhatsApp copy sent
  // to the paired number is the durable one.
  if (attempt.status === 'done' && attempt.sessionId && !attempt.sessionRevealed) {
    out.sessionId = attempt.sessionId;
    attempt.sessionRevealed = true;
  }
  return out;
}

function cleanupAttempt(attempt, { keepRecord = true } = {}) {
  if (attempt.cleaned) return;
  attempt.cleaned = true;
  clearTimeout(attempt.expiryTimer);
  if (attempt.phone && activeByPhone.get(attempt.phone) === attempt.id) {
    activeByPhone.delete(attempt.phone);
  }
  try { attempt.sock?.ev?.removeAllListeners?.(); } catch {}
  // End the socket WITHOUT logout(): logging out would unregister the
  // linked device and invalidate the SESSION_ID we just issued.
  try { attempt.sock?.end?.(undefined); } catch {}
  try { attempt.sock?.ws?.close?.(); } catch {}
  attempt.sock = null;
  if (attempt.tmpDir) {
    try { fs.rmSync(attempt.tmpDir, { recursive: true, force: true }); } catch {}
    attempt.tmpDir = null;
  }
  if (keepRecord) {
    setTimeout(() => attempts.delete(attempt.id), RECORD_KEEP_MS).unref?.();
  } else {
    attempts.delete(attempt.id);
  }
  attempt.waiters?.forEach((resolve) => resolve());
  attempt.waiters = [];
}

function failAttempt(attempt, status, message) {
  if (attempt.status === 'done') return;
  attempt.status = status;
  if (message) attempt.error = message;
  cleanupAttempt(attempt);
}

async function finishAttempt(attempt) {
  if (attempt.finishing || attempt.status === 'done') return;
  attempt.finishing = true;
  attempt.status = 'connected';
  attempt.waiters?.forEach((resolve) => resolve());

  try {
    // Give creds.update a moment to flush creds.json to disk.
    const credsPath = path.join(attempt.tmpDir, 'creds.json');
    let creds = null;
    for (let i = 0; i < 20; i++) {
      try {
        const parsed = JSON.parse(fs.readFileSync(credsPath, 'utf8'));
        if (parsed && (parsed.registered || parsed.me)) { creds = parsed; break; }
        creds = parsed;
      } catch {}
      await new Promise((r) => setTimeout(r, 500));
    }
    if (!creds) throw new Error('Credentials were not saved. Please try again.');

    const sessionId = encodeSessionId(creds);
    attempt.sessionId = sessionId;

    // The paired number: known upfront in code mode; from the socket in QR mode.
    const pairedPhone = attempt.phone
      || String(attempt.sock?.user?.id || '').split(/[:@]/)[0].replace(/\D/g, '');
    attempt.phone = pairedPhone || attempt.phone;

    if (pairedPhone && attempt.sock) {
      try {
        await attempt.sock.sendMessage(`${pairedPhone}@s.whatsapp.net`, {
          text: sessionMessage(sessionId),
        });
        attempt.messageSent = true;
      } catch {
        attempt.messageSent = false; // site copy below is the backup
      }
    }

    attempt.status = 'done';
  } catch (err) {
    attempt.status = 'error';
    attempt.error = err.message || 'Pairing failed. Please try again.';
  } finally {
    cleanupAttempt(attempt);
  }
}

async function startSocket(attempt, deps) {
  const { useMultiFileAuthState, makeWASocket, fetchLatestBaileysVersion,
    makeCacheableSignalKeyStore, Browsers, pino } = deps;

  const { state, saveCreds } = await useMultiFileAuthState(attempt.tmpDir);
  attempt.state = state;

  let version;
  try { ({ version } = await fetchLatestBaileysVersion()); } catch {}

  const logger = pino({ level: 'silent' });
  const sock = makeWASocket({
    version,
    logger,
    browser: Browsers.ubuntu('Chrome'),
    printQRInTerminal: false,
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, logger),
    },
    markOnlineOnConnect: false,
    generateHighQualityLinkPreview: false,
    connectTimeoutMs: 60000,
    emitOwnEvents: false,
    mobile: false,
    shouldSyncHistoryMessage: () => false,
  });
  attempt.sock = sock;

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async (update) => {
    const { connection, qr, lastDisconnect } = update || {};
    if (attempt.cleaned || attempt.status === 'done') return;

    if (qr && !state.creds.registered) {
      if (attempt.mode === 'pair' && !attempt.codeRequested) {
        // Correct trigger (same as commands/utility/pair.js): request the
        // code the moment WhatsApp sends the QR challenge.
        attempt.codeRequested = true;
        try {
          const code = await sock.requestPairingCode(attempt.phone);
          attempt.code = formatPairingCode(code);
          attempt.status = 'code';
        } catch (err) {
          failAttempt(attempt, 'error', `Could not get a pairing code: ${err.message}`);
          return;
        }
        attempt.waiters?.forEach((resolve) => resolve());
      } else if (attempt.mode === 'qr') {
        try {
          const QRCode = deps.QRCode;
          attempt.qrDataUrl = await QRCode.toDataURL(qr, {
            width: 420, margin: 2, errorCorrectionLevel: 'M',
            color: { dark: '#06231c', light: '#ffffff' },
          });
          attempt.status = 'qr';
          attempt.waiters?.forEach((resolve) => resolve());
        } catch {
          failAttempt(attempt, 'error', 'Could not render the QR code. Please try again.');
          return;
        }
      }
    }

    if (connection === 'open') {
      finishAttempt(attempt);
      return;
    }

    if (connection === 'close' && !attempt.finishing) {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      // 515 = restart required, normal right after pairing: reconnect with
      // the same auth state so the socket reaches 'open'.
      if (statusCode === 515 && attempt.restarts < 3) {
        attempt.restarts += 1;
        try { sock.ev.removeAllListeners(); } catch {}
        startSocket(attempt, deps).catch((err) =>
          failAttempt(attempt, 'error', err.message));
        return;
      }
      if (statusCode === 401) {
        failAttempt(attempt, 'error', 'WhatsApp logged this attempt out. Please try again.');
      } else if (attempt.status === 'pending') {
        failAttempt(attempt, 'error', 'Connection closed before pairing. Wait a few seconds and try again.');
      }
      // If a code/QR was already shown, keep waiting until expiry —
      // transient closes are common while the user links the device.
    }
  });
}

async function loadPairingDeps() {
  const wolf = await import('wolfsocket');
  const pino = (await import('pino')).default;
  let QRCode = null;
  try { QRCode = (await import('qrcode')).default; } catch {}
  return {
    useMultiFileAuthState: wolf.useMultiFileAuthState,
    makeWASocket: wolf.default,
    fetchLatestBaileysVersion: wolf.fetchLatestBaileysVersion,
    makeCacheableSignalKeyStore: wolf.makeCacheableSignalKeyStore,
    Browsers: wolf.Browsers,
    pino,
    QRCode,
  };
}

export async function startAttempt(mode, phone, depsOverride) {
  const id = crypto.randomBytes(24).toString('hex');
  const attempt = {
    id,
    mode,
    phone: phone || null,
    status: 'pending',
    code: null,
    qrDataUrl: null,
    sessionId: null,
    sessionRevealed: false,
    messageSent: false,
    error: null,
    codeRequested: false,
    finishing: false,
    cleaned: false,
    restarts: 0,
    waiters: [],
    tmpDir: fs.mkdtempSync(path.join(os.tmpdir(), 'wishbot-pair-')),
    expiresAt: Date.now() + ATTEMPT_TTL_MS,
    expiryTimer: null,
    sock: null,
    state: null,
  };
  attempts.set(id, attempt);
  if (phone) activeByPhone.set(phone, id);

  attempt.expiryTimer = setTimeout(() => {
    if (attempt.status !== 'done') {
      failAttempt(attempt, 'expired', 'This attempt expired. Start again to get a fresh code.');
    }
  }, ATTEMPT_TTL_MS);
  attempt.expiryTimer.unref?.();

  try {
    const deps = depsOverride || (await loadPairingDeps());
    if (mode === 'qr' && !deps.QRCode) {
      throw new Error('QR mode is unavailable on this deployment (qrcode package missing). Use the pairing code instead.');
    }
    await startSocket(attempt, deps);
  } catch (err) {
    failAttempt(attempt, 'error',
      /Cannot find (package|module)/.test(err.message)
        ? 'Pairing is not installed on this deployment yet (run npm install in pairing-site).'
        : err.message);
  }
  return attempt;
}

function waitForAttempt(attempt, ms) {
  if (attempt.status !== 'pending') return Promise.resolve();
  return Promise.race([
    new Promise((resolve) => attempt.waiters.push(resolve)),
    new Promise((resolve) => setTimeout(resolve, ms)),
  ]);
}

// ---------------------------------------------------------------------------
// HTTP layer (node:http, no framework dependency)
// ---------------------------------------------------------------------------

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.ico': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function sendJson(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(data);
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 16 * 1024) req.destroy();
    });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch { resolve(null); }
    });
    req.on('error', () => resolve(null));
  });
}

function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown')
    .split(',')[0].trim();
}

export function createServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const pathname = url.pathname;

      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('X-Frame-Options', 'DENY');

      if (req.method === 'GET' && pathname === '/banner.jpg') {
        res.writeHead(200, {
          'Content-Type': 'image/jpeg',
          'Cache-Control': 'public, max-age=86400',
        });
        return res.end(getBannerBuffer());
      }

      if (req.method === 'GET' && (pathname === '/favicon.svg' || pathname === '/favicon.ico')) {
        const file = path.join(PUBLIC_DIR, 'favicon.svg');
        res.writeHead(200, {
          'Content-Type': 'image/svg+xml',
          'Cache-Control': 'public, max-age=86400',
        });
        return res.end(fs.readFileSync(file));
      }

      if (req.method === 'GET' && pathname === '/api/config') {
        return sendJson(res, 200, { siteName: SITE_NAME, ownerNumber: OWNER_NUMBER });
      }

      if (req.method === 'POST' && pathname === '/api/pair') {
        const body = await readJsonBody(req);
        if (!body) return sendJson(res, 400, { error: 'Invalid JSON body.' });
        const phone = validatePhone(body.phone);
        if (!phone) {
          return sendJson(res, 400, {
            error: 'Enter your full WhatsApp number with country code, digits only (7–15 digits, no leading 0). Example: 254136114450',
          });
        }
        if (activeByPhone.has(phone)) {
          return sendJson(res, 409, { error: 'A pairing attempt for this number is already running. Wait for it to finish or expire (~3 minutes).' });
        }
        if (rateLimited(`ip:${clientIp(req)}`, 10) || rateLimited(`phone:${phone}`, 5)) {
          return sendJson(res, 429, { error: 'Too many attempts. Please wait a few minutes and try again.' });
        }
        const attempt = await startAttempt('pair', phone);
        await waitForAttempt(attempt, CODE_WAIT_MS);
        const status = publicStatus(attempt);
        return sendJson(res, attempt.status === 'error' ? 502 : attempt.code ? 200 : 202, status);
      }

      if (req.method === 'POST' && pathname === '/api/qr') {
        if (rateLimited(`ip:${clientIp(req)}`, 10)) {
          return sendJson(res, 429, { error: 'Too many attempts. Please wait a few minutes and try again.' });
        }
        const attempt = await startAttempt('qr', null);
        await waitForAttempt(attempt, CODE_WAIT_MS);
        const status = publicStatus(attempt);
        return sendJson(res, attempt.status === 'error' ? 502 : attempt.qrDataUrl ? 200 : 202, status);
      }

      const statusMatch = pathname.match(/^\/api\/status\/([a-f0-9]{48})$/);
      if (req.method === 'GET' && statusMatch) {
        const attempt = attempts.get(statusMatch[1]);
        if (!attempt) return sendJson(res, 404, { error: 'Unknown or expired attempt.' });
        return sendJson(res, 200, publicStatus(attempt));
      }

      if (req.method === 'GET') {
        const rel = pathname === '/' ? 'index.html' : pathname.slice(1);
        const file = path.normalize(path.join(PUBLIC_DIR, rel));
        if (file.startsWith(PUBLIC_DIR) && fs.existsSync(file) && fs.statSync(file).isFile()) {
          res.writeHead(200, {
            'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
            'Cache-Control': rel === 'index.html' ? 'no-cache' : 'public, max-age=3600',
          });
          return res.end(fs.readFileSync(file));
        }
      }

      return sendJson(res, 404, { error: 'Not found.' });
    } catch (err) {
      return sendJson(res, 500, { error: 'Server error. Please try again.' });
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  createServer().listen(port, () => {
    console.log(`${SITE_NAME} pairing site listening on port ${port}`);
  });
}
