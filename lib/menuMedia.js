// lib/menuMedia.js — WISHBOT default picture.
//
// The custom WISHBOT banner is embedded as base64 JPEG in
// lib/wishbotImage.js, so the default picture works everywhere with no
// external image host and no sharp. The tracked SVG logo rendered via
// sharp remains only as a fallback if the embedded image ever fails.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getWishbotImageBuffer, getWishbotThumbnailBuffer } from './wishbotImage.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOGO_SVG = path.join(__dirname, '..', 'commands', 'menus', 'media', 'wishbot.svg');

let _cachedLogo = null;

export async function getWishbotLogoBuffer() {
  if (_cachedLogo) return _cachedLogo;
  try {
    const embedded = getWishbotImageBuffer();
    if (embedded?.length) {
      _cachedLogo = embedded;
      return _cachedLogo;
    }
  } catch {}
  try {
    if (!fs.existsSync(LOGO_SVG)) return null;
    const sharp = (await import('sharp')).default;
    _cachedLogo = await sharp(fs.readFileSync(LOGO_SVG))
      .resize(1000, 1000, { fit: 'cover' })
      .jpeg({ quality: 86 })
      .toBuffer();
    return _cachedLogo;
  } catch {
    return null;
  }
}

// Small JPEG for externalAdReply thumbnails (buffer form).
export function getWishbotThumbBuffer() {
  try {
    return getWishbotThumbnailBuffer();
  } catch {
    return null;
  }
}
