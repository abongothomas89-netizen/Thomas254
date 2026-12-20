/**
 * audioDownloader.js — audio download via NovaPlay (the old Keith /
 * yt-dlp / Cobalt chain is dead and was removed 2026-12-20).
 */
import { novaAudio } from './novaplayApi.js';

export async function downloadAudioWithFallback(ytUrl) {
    const buf = await novaAudio(ytUrl);
    if (!buf) console.log('[audioFallback] ❌ NovaPlay failed');
    return buf;
}
