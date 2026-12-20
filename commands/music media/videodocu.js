import { getBotName } from '../../lib/botname.js';
import { novaSearch, novaVideo } from '../../lib/novaplayApi.js';

const extractYouTubeId = (url) => url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|v\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/)?.[1] || null;

export default {
  name: "videodoc",
  description: "Download YouTube videos as document via NovaPlay",
  async execute(sock, m, args) {
    const jid = m.key.remoteJid;
    try {
      if (!args.length) {
        return sock.sendMessage(jid, {
          text: `🎬 *YouTube Video Downloader*\n\nUsage:\n• \`videodoc song name\`\n• \`videodoc https://youtube.com/watch?v=...\`\n\nExample: videodoc Not Like Us`
        }, { quoted: m });
      }
      const searchQuery = args.join(" ");
      await sock.sendMessage(jid, { react: { text: '⏳', key: m.key } });
      let videoUrl = '', videoTitle = 'YouTube Video', videoThumbnail = '';
      if (/^https?:\/\//i.test(searchQuery)) {
        const videoId = extractYouTubeId(searchQuery);
        if (!videoId) {
          await sock.sendMessage(jid, { react: { text: '❌', key: m.key } });
          return sock.sendMessage(jid, { text: `❌ Invalid YouTube URL\nPlease provide a valid YouTube link.` }, { quoted: m });
        }
        videoUrl = searchQuery;
        videoThumbnail = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
      } else {
        const items = await novaSearch(searchQuery, 1).catch(() => []);
        if (!items.length) {
          await sock.sendMessage(jid, { react: { text: '❌', key: m.key } });
          return sock.sendMessage(jid, { text: `❌ No videos found for "${searchQuery}"\nTry different keywords or use direct YouTube link.` }, { quoted: m });
        }
        videoUrl = items[0].url; videoTitle = items[0].title; videoThumbnail = items[0].thumbnail;
      }
      await sock.sendMessage(jid, { react: { text: '📥', key: m.key } });
      const buffer = await novaVideo(videoUrl, 360);
      if (!buffer) {
        await sock.sendMessage(jid, { react: { text: '❌', key: m.key } });
        return sock.sendMessage(jid, { text: `❌ Download failed. Please try again later.` }, { quoted: m });
      }
      const fileSizeMB = (buffer.length / (1024 * 1024)).toFixed(1);
      if (parseFloat(fileSizeMB) > 99) {
        await sock.sendMessage(jid, { react: { text: '❌', key: m.key } });
        return sock.sendMessage(jid, { text: `❌ Video too large: ${fileSizeMB}MB\nMax size: 99MB` }, { quoted: m });
      }
      await sock.sendMessage(jid, {
        document: buffer, mimetype: "video/mp4",
        fileName: `${videoTitle.substring(0, 100)}.mp4`.replace(/[^\w\s.-]/gi, ''),
        caption: `🎬 *${videoTitle}*\n📹 360p • ${fileSizeMB}MB\n⚡ Source: NovaPlay`,
        contextInfo: { externalAdReply: {
          title: videoTitle.substring(0, 70), body: `YouTube Video • ${getBotName()}`,
          mediaType: 2, thumbnailUrl: videoThumbnail, mediaUrl: videoUrl, sourceUrl: videoUrl,
          showAdAttribution: false, renderLargerThumbnail: false } }
      }, { quoted: m });
      await sock.sendMessage(jid, { react: { text: '✅', key: m.key } });
    } catch (error) {
      console.error("❌ [VIDEODOC] Error:", error);
      await sock.sendMessage(jid, { react: { text: '❌', key: m.key } }).catch(() => {});
      await sock.sendMessage(jid, { text: `❌ Failed to download video\nError: ${error.message.substring(0, 100)}` }, { quoted: m }).catch(() => {});
    }
  }
};
