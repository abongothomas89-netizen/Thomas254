// lib/ytDownloader.js — ONE shared YouTube download core for all YT commands.
//
// Every YT command runs the same core.
// All of those sources died, so search + audio + video now go through
// NovaPlay only (lib/novaplayApi.js, tested 2026-12-20). One source means
// commands fail fast instead of hanging through a chain of dead endpoints.

import { detectAudioFormat, buildAudioMessage, buildAudioDocumentMessage } from './audioMessage.js';

const DEFAULT_DEADLINE_MS = 240_000;
const SOURCE_TIMEOUT_MS = { novaplay: 120_000 };

export function maxBytes() {
  const mb = Number(process.env.YT_MAX_MB) || 100;
  return mb * 1024 * 1024;
}

export function validateMedia(buf, mode) {
  if (!buf || !Buffer.isBuffer(buf) || buf.length < 10_000) return false;
  if (buf.length > maxBytes()) return false;
  const head = buf.slice(0, 60).toString('utf8').toLowerCase();
  if (head.includes('<!doctype') || head.includes('<html')) return false;
  if (mode === 'video') {
    const sig = buf.slice(4, 8).toString('ascii');
    return ['ftyp', 'free', 'moov', 'mdat'].includes(sig);
  }
  // audio: any real audio container (mp3/m4a/ogg/webm/wav/flac)
  return detectAudioFormat(buf) !== null;
}

function withTimeout(promise, ms, label) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${label} timed out`)), ms); }),
  ]).finally(() => clearTimeout(timer));
}

async function defaultDeps() {
  const [nova, botname] = await Promise.all([
    import('./novaplayApi.js'),
    import('./botname.js').catch(() => ({ getBotName: () => 'WISHBOT' })),
  ]);
  return {
    novaSearch: nova.novaSearch,
    novaDownload: nova.novaDownload,
    getBotName: botname.getBotName || (() => 'WISHBOT'),
    fetchThumbnail: async (url) => {
      const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
      if (!res.ok) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      return buf.length > 1000 && buf.length <= 2 * 1024 * 1024 ? buf : null;
    },
  };
}

export async function resolveVideo(q, deps) {
  if (/^https?:\/\//i.test(q)) {
    const id = q.match(/(?:v=|youtu\.be\/|\/shorts\/|\/live\/)([^&?\/\s]{11})/i)?.[1];
    if (!id) throw new Error('bad-url');
    return { videoId: id, title: q, thumbnail: `https://img.youtube.com/vi/${id}/hqdefault.jpg` };
  }
  try {
    const items = await deps.novaSearch(q, 1);
    if (items?.length) {
      const t = items[0];
      return { videoId: t.id, title: t.title || q, thumbnail: t.thumbnail || `https://img.youtube.com/vi/${t.id}/hqdefault.jpg` };
    }
  } catch (e) { console.log(`[yt] NovaPlay search failed: ${e.message}`); }
  throw new Error('not-found');
}

export function sourceChain(mode, deps, info) {
  const ytUrl = `https://youtube.com/watch?v=${info.videoId}`;
  return [
    ['novaplay', () => deps.novaDownload(ytUrl, mode, mode === 'video' ? 360 : 128)],
  ];
}

export async function downloadYt({ mode, info, deps, deadlineMs = DEFAULT_DEADLINE_MS, timeouts = SOURCE_TIMEOUT_MS }) {
  const started = Date.now();
  for (const [name, fn] of sourceChain(mode, deps, info)) {
    const remaining = deadlineMs - (Date.now() - started);
    if (remaining <= 0) { console.log('[yt] overall deadline reached'); break; }
    try {
      const result = await withTimeout(Promise.resolve().then(fn), Math.min(timeouts[name] || 90_000, remaining), name);
      if (result?.buffer && validateMedia(result.buffer, mode)) {
        console.log(`[yt/${mode}] ✅ ${name} (${(result.buffer.length / 1024 / 1024).toFixed(1)}MB)`);
        return { ...result, source: name };
      }
      if (result?.buffer) console.log(`[yt/${mode}] ${name} returned invalid/oversized media, trying next`);
    } catch (e) {
      console.log(`[yt/${mode}] ${name} failed: ${e.message}`);
    }
  }
  return null;
}

export function createYtHandler({ mode, document = false, label, deps: injectedDeps } = {}) {
  const isAudio = mode === 'audio';
  return async function execute(sock, m, args, prefix) {
    const jid = m.key.remoteJid;
    const p = prefix || '.';
    const quotedText = m.quoted?.text?.trim()
      || m.message?.extendedTextMessage?.contextInfo?.quotedMessage?.conversation?.trim() || '';
    const searchQuery = args?.length > 0 ? args.join(' ') : quotedText;
    const cmd = label.toLowerCase();

    if (!searchQuery) {
      return sock.sendMessage(jid, {
        text: `┌─⧭⊷ ${isAudio ? '🎵' : '🎬'} *${label}${document ? ' (DOCUMENT)' : ''}*\n│\n├◆ *${p}${cmd} <${isAudio ? 'song' : 'video'} name or YouTube URL>*\n│\n└─⧭⊷ > *Powered by Othuoma Tech*`,
      }, { quoted: m });
    }

    console.log(`${isAudio ? '🎵' : '🎬'} [${label}] Request: ${searchQuery}`);
    await sock.sendMessage(jid, { react: { text: '⏳', key: m.key } }).catch(() => {});

    try {
      const deps = injectedDeps || await defaultDeps();
      const info = await resolveVideo(searchQuery, deps);
      await sock.sendMessage(jid, { react: { text: '📥', key: m.key } }).catch(() => {});

      const result = await downloadYt({ mode, info, deps });
      if (!result) {
        await sock.sendMessage(jid, { react: { text: '❌', key: m.key } }).catch(() => {});
        return sock.sendMessage(jid, { text: '❌ Download failed — NovaPlay is unavailable right now. Please try again in a few minutes.' }, { quoted: m });
      }

      const buffer = result.buffer;
      const sizeLabel = (buffer.length / 1024 / 1024).toFixed(1);
      const trackTitle = result.title || info.title || (isAudio ? 'Audio' : 'Video');
      const cleanTitle = String(trackTitle).replace(/[^\w\s.-]/gi, '').substring(0, 50) || (isAudio ? 'audio' : 'video');
      const ext = isAudio ? 'mp3' : 'mp4';
      const botName = deps.getBotName ? deps.getBotName() : 'Othuoma Bot';

      let thumbnailBuffer = null;
      if (info.thumbnail && deps.fetchThumbnail) {
        try { thumbnailBuffer = await deps.fetchThumbnail(info.thumbnail); } catch {}
      }

      if (document && isAudio) {
        await sock.sendMessage(jid, buildAudioDocumentMessage(buffer, cleanTitle,
          `🎵 *${trackTitle}*\n📦 ${sizeLabel}MB\n\n🤖 *${botName}*`), { quoted: m });
      } else if (document) {
        await sock.sendMessage(jid, {
          document: buffer,
          mimetype: 'video/mp4',
          fileName: `${cleanTitle}.${ext}`,
          caption: `🎬 *${trackTitle}*\n📦 ${sizeLabel}MB\n\n🤖 *${botName}*`,
        }, { quoted: m });
      } else if (isAudio) {
        // Plain audio only: no externalAdReply card, truthful mimetype/ext.
        // The ad-card wrapper + hardcoded audio/mpeg made audio undeliverable
        // to everyone except the bot owner (one tick, never downloads).
        const audioMsg = buildAudioMessage(buffer, cleanTitle);
        console.log(`[yt/audio] sending ${audioMsg.mimetype} (${audioMsg.fileName}, ${sizeLabel}MB) via ${result.source}`);
        await sock.sendMessage(jid, audioMsg, { quoted: m });
      } else {
        await sock.sendMessage(jid, {
          video: buffer, mimetype: 'video/mp4',
          caption: `🎬 *${trackTitle}*\n📹 ${result.quality || '360p'}\n📦 ${sizeLabel}MB\n\n🤖 *${botName}*`,
          fileName: `${cleanTitle}.mp4`, thumbnail: thumbnailBuffer, gifPlayback: false,
        }, { quoted: m });
      }

      await sock.sendMessage(jid, { react: { text: '✅', key: m.key } }).catch(() => {});
      console.log(`✅ [${label}] Success via ${result.source}: ${trackTitle} (${sizeLabel}MB)`);
    } catch (error) {
      console.error(`❌ [${label}] Error:`, error.message);
      await sock.sendMessage(jid, { react: { text: '❌', key: m.key } }).catch(() => {});
      const friendly = error.message === 'bad-url'
        ? '❌ Could not extract a YouTube video ID from that URL.'
        : error.message === 'not-found'
          ? `❌ No results found for: ${searchQuery}`
          : '❌ Download failed — please try again in a few minutes.';
      await sock.sendMessage(jid, { text: friendly }, { quoted: m }).catch(() => {});
    }
  };
}

// Shared audio download for other commands (e.g. codelyrics).
export async function downloadAudioByQuery(query) {
  const deps = await defaultDeps();
  const info = await resolveVideo(query, deps);
  const result = await downloadYt({ mode: 'audio', info, deps, deadlineMs: 120_000 });
  return result ? { buffer: result.buffer, title: result.title || info.title, source: result.source } : null;
}
