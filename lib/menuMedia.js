// lib/menuMedia.js — WISHBOT menu logo.
//
// The tracked logo is an SVG (commands/menus/media/wishbot.svg) so it can
// live in git as text. WhatsApp needs a raster image, so render it to JPEG
// with sharp when available (sharp is an optional dependency). Callers must
// handle a null return by falling back to a text menu.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOGO_SVG = path.join(__dirname, '..', 'commands', 'menus', 'media', 'wishbot.svg');

let _cachedLogo = null;

export async function getWishbotLogoBuffer() {
  if (_cachedLogo) return _cachedLogo;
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
