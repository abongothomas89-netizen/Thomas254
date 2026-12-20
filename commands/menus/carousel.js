// .carousel — wolfcarousel category menu (experimental).
// Tap routing: button ids are "<prefix><menucommand>" so the existing
// templateButtonReply extraction + button-click recovery dispatches them.
//
// Card images: the custom WISHBOT banner (embedded in lib/wishbotImage.js)
// on every card, uploaded ONCE through wolfsocket and cached as a ready
// imageMessage for the life of the socket. Category title/body/buttons
// still differ per card.
// Why not wolfcarousel's documented image:{buffer,mimetype}? Verified
// against wolfsocket 1.0.1: generateWAMessageContent ->
// prepareWAMessageMedia -> getStream(item) only accepts a bare Buffer,
// {stream} or {url}; {buffer,mimetype} crashes on item.url.toString().
// CAROUSEL_IMAGE_URL env overrides all cards with a single URL if set.

const CATEGORIES = [
  { title: '🤖 AI', label: 'AI', cmd: 'gpt', body: 'Chat, image gen, AI tools', icon: 'chip', c1: '#8b5cf6', c2: '#22d3ee', dark: '#1c0f38' },
  { title: '📥 Downloaders', label: 'DOWNLOADERS', cmd: 'downloadmenu', body: 'YouTube, TikTok, IG, FB', icon: 'download', c1: '#10b981', c2: '#a3e635', dark: '#04281d' },
  { title: '👥 Group', label: 'GROUP', cmd: 'groupinfo', body: 'Admin and group tools', icon: 'group', c1: '#38bdf8', c2: '#6366f1', dark: '#0a1a38' },
  { title: '🎌 Anime', label: 'ANIME', cmd: 'animemenu', body: 'Reaction stickers', icon: 'cat', c1: '#ec4899', c2: '#a855f7', dark: '#2e0a24' },
  { title: '🎵 Music', label: 'MUSIC', cmd: 'song', body: 'Play and download songs', icon: 'music', c1: '#f43f5e', c2: '#fb923c', dark: '#330a14' },
  { title: '🛠️ Tools', label: 'TOOLS', cmd: 'ping', body: 'Utilities and converters', icon: 'gear', c1: '#14b8a6', c2: '#2dd4bf', dark: '#042723' },
  { title: '👑 Owner', label: 'OWNER', cmd: 'ownermenu', body: 'Owner controls', icon: 'crown', c1: '#eab308', c2: '#f97316', dark: '#2e1f04' },
  { title: '🎮 Games', label: 'GAMES', cmd: 'menu', body: 'Fun and games', icon: 'pad', c1: '#6366f1', c2: '#ec4899', dark: '#141038' },
];

// Uploaded imageMessage cached per socket: 1 upload on first use,
// zero after that (a reconnect creates a new socket object).
const _mediaCache = new WeakMap();
async function cardMedia(sock) {
  let p = _mediaCache.get(sock);
  if (!p) {
    p = singleImageMedia(sock).catch((e) => { _mediaCache.delete(sock); throw e; });
    _mediaCache.set(sock, p);
  }
  return p;
}

// Single WISHBOT banner image for every card.
async function singleImageMedia(sock) {
  const { getWishbotLogoBuffer } = await import('../../lib/menuMedia.js');
  const raw = await getWishbotLogoBuffer();
  if (!raw) throw new Error('WISHBOT logo unavailable');
  const jpeg = raw; // embedded 1000x1000 JPEG, no sharp needed
  const { generateWAMessageContent } = await import('wolfsocket');
  const uploaded = await generateWAMessageContent(
    { image: jpeg },
    { upload: sock.waUploadToServer },
  );
  if (!uploaded?.imageMessage) throw new Error('upload returned no imageMessage');
  return CATEGORIES.map(() => ({ imageMessage: uploaded.imageMessage }));
}

export const carouselInternals = { CATEGORIES };

export default {
  name: 'carousel',
  aliases: ['carmenu', 'cards'],
  description: 'Scrolling card menu (experimental)',
  category: 'menus',
  usage: 'carousel',
  async execute(sock, msg, args = [], PREFIX = '.') {
    const jid = msg.key.remoteJid;
    const fallback = () => sock.sendMessage(jid, {
      text: '🤖 *Othuoma MENU*\n' + CATEGORIES.map((c) => `• ${c.title} — ${PREFIX}${c.cmd}`).join('\n'),
    }, { quoted: msg });
    if (String(process.env.CAROUSEL || '').toLowerCase() === 'false' || ['0','false','off','no'].includes(String(process.env.WOLFCAROUSEL || '').toLowerCase())) return fallback();
    try {
      const { sendCarousel, card } = await import('wolfcarousel');
      let mediaList;
      if (process.env.CAROUSEL_IMAGE_URL) {
        mediaList = CATEGORIES.map(() => ({ image: { url: process.env.CAROUSEL_IMAGE_URL } }));
      } else {
        try {
          mediaList = await cardMedia(sock);
        } catch (e) {
          console.error('[CAROUSEL] WISHBOT image upload failed:', e?.stack || e?.message || e);
          mediaList = await singleImageMedia(sock);
        }
      }
      const cards = CATEGORIES.map((cat, i) => card({
        ...mediaList[i],
        title: cat.title, body: cat.body, footer: 'Othuoma Tech',
        buttons: [{
          name: 'quick_reply',
          buttonParamsJson: JSON.stringify({ display_text: `Open ${cat.title}`, id: `${PREFIX}${cat.cmd}` }),
        }],
      }));
      const sent = await sendCarousel(sock, jid, { cards, quoted: msg });
      console.log(`[CAROUSEL] sent ${cards.length} cards to group=${String(jid).endsWith('@g.us')}`);
      return sent;
    } catch (e) {
      console.error('[CAROUSEL] failed, text fallback:', e?.stack || e?.message || e);
      return fallback();
    }
  },
};
