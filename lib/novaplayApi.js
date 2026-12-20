// lib/novaplayApi.js — NovaPlay YouTube search + download (primary/only
// song & YouTube source). Tested 2026-12-20: unauthenticated JSON GET.
//   Search:   GET /api/search?q={query}
//   Download: GET /api/download?url={youtube_url}&format={mp3|mp4}&quality={n}
// Quirks: mp3 is really 128kbps; format is the switch; mp4 defaults to 360;
// download_url is short-lived — fetch it immediately, never cache it.

const BASE = (process.env.NOVAPLAY_API_URL || 'https://novaplay.apps.sadenet.tech').replace(/\/+$/, '');

function maxBytes() {
  const mb = Number(process.env.YT_MAX_MB) || 100;
  return mb * 1024 * 1024;
}

function fmtDuration(sec) {
  const s = Number(sec) || 0;
  if (!s) return '';
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
           : `${m}:${String(r).padStart(2, '0')}`;
}

export function validateNovaMedia(buf, mode) {
  if (!buf || !Buffer.isBuffer(buf) || buf.length < 10_000) return false;
  if (buf.length > maxBytes()) return false;
  const head = buf.slice(0, 60).toString('utf8').toLowerCase();
  if (head.includes('<!doctype') || head.includes('<html')) return false;
  if (mode === 'video') {
    return ['ftyp', 'free', 'moov', 'mdat'].includes(buf.slice(4, 8).toString('ascii'));
  }
  // audio: ID3 / MPEG frame sync / OGG / ftyp(m4a) / RIFF(wav) / fLaC
  if (buf.slice(0, 3).toString('ascii') === 'ID3') return true;
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return true;
  const sig = buf.slice(0, 4).toString('ascii');
  return ['OggS', 'RIFF', 'fLaC'].includes(sig) || buf.slice(4, 8).toString('ascii') === 'ftyp';
}

async function fetchJson(url, timeoutMs) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { accept: 'application/json' } });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || data.success === false) {
    throw new Error(`NovaPlay HTTP ${res.status}${data?.error ? ': ' + data.error : ''}`);
  }
  return data;
}

// Returns [{id, videoId, title, author, artist, channelTitle, duration,
// durationSeconds, views, thumbnail, url, youtubeURL}]
export async function novaSearch(query, limit = 10, timeoutMs = 30_000) {
  const data = await fetchJson(`${BASE}/api/search?q=${encodeURIComponent(query)}`, timeoutMs);
  const results = Array.isArray(data.results) ? data.results : [];
  return results.slice(0, limit).map((v) => {
    const id = v.id || v.videoId || '';
    return {
      id, videoId: id,
      title: v.title || query,
      author: v.author || '', artist: v.author || '', channelTitle: v.author || '',
      duration: fmtDuration(v.duration), durationSeconds: Number(v.duration) || 0,
      views: v.views || 0,
      thumbnail: v.thumbnail || (id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : ''),
      url: v.url || `https://www.youtube.com/watch?v=${id}`,
      youtubeURL: v.url || `https://www.youtube.com/watch?v=${id}`,
    };
  }).filter((v) => v.id);
}

// Resolve a YouTube URL to a fresh direct download URL. Do not cache it.
export async function novaResolve(ytUrl, format = 'mp3', quality, timeoutMs = 60_000) {
  const q = quality ?? (format === 'mp4' ? 360 : 128);
  const data = await fetchJson(
    `${BASE}/api/download?url=${encodeURIComponent(ytUrl)}&format=${format}&quality=${q}`, timeoutMs);
  const downloadUrl = data.download_url || data.download?.data?.downloadUrl || null;
  if (!downloadUrl) throw new Error('NovaPlay: no download_url in response');
  return { downloadUrl, title: data.title || '', quality: String(data.quality || q), format };
}

async function downloadBuffer(url, timeoutMs) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'user-agent': 'Mozilla/5.0' },
  });
  if (!res.ok) throw new Error(`NovaPlay file HTTP ${res.status}`);
  const len = Number(res.headers.get('content-length')) || 0;
  if (len > maxBytes()) throw new Error(`NovaPlay file too large (${(len / 1048576).toFixed(1)}MB)`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > maxBytes()) throw new Error(`NovaPlay file too large (${(buf.length / 1048576).toFixed(1)}MB)`);
  return buf;
}

// mode: 'audio' | 'video'. Returns {buffer, title, quality, source:'novaplay'} or null.
export async function novaDownload(ytUrl, mode = 'audio', quality, timeoutMs = 120_000) {
  const format = mode === 'video' ? 'mp4' : 'mp3';
  const resolved = await novaResolve(ytUrl, format, quality, Math.min(timeoutMs, 60_000));
  const buffer = await downloadBuffer(resolved.downloadUrl, timeoutMs);
  if (!validateNovaMedia(buffer, mode)) throw new Error('NovaPlay returned invalid media');
  return {
    buffer,
    title: resolved.title,
    quality: mode === 'video' ? `${resolved.quality}p` : `${resolved.quality}kbps`,
    source: 'novaplay',
  };
}

export async function novaAudio(ytUrl) {
  try { return (await novaDownload(ytUrl, 'audio')).buffer; }
  catch (e) { console.log(`[novaplay/audio] ${e.message}`); return null; }
}

export async function novaVideo(ytUrl, quality = 360) {
  try { return (await novaDownload(ytUrl, 'video', quality)).buffer; }
  catch (e) { console.log(`[novaplay/video] ${e.message}`); return null; }
}

// Shape-compatible with the old wolvarex ytmp3 download helper.
export async function novaAudioById(videoId) {
  try {
    const r = await novaDownload(`https://www.youtube.com/watch?v=${videoId}`, 'audio');
    return { buffer: r.buffer, title: r.title };
  } catch (e) { console.log(`[novaplay/audioById] ${e.message}`); return null; }
}
