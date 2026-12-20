import axios from "axios";
import { getBotName } from '../../lib/botname.js';
import { getWishbotThumbBuffer } from '../../lib/menuMedia.js';

export default {
  name: "up",
  description: "Check bot uptime and system status",

  async execute(sock, m, args, PREFIX) {
    try {
      const jid = m.key.remoteJid;
      const sender = m.key.participant || m.key.remoteJid;

      function createFakeContact(message) {
        return {
          key: {
            participants: "0@s.whatsapp.net",
            remoteJid: "status@broadcast",
            fromMe: false,
            id: getBotName()
          },
          message: {
            contactMessage: {
              vcard: `BEGIN:VCARD\nVERSION:3.0\nN:Sy;Bot;;;\nFN:${getBotName()}\nitem1.TEL;waid=${message.key.participant?.split('@')[0] || message.key.remoteJid.split('@')[0]}:${message.key.participant?.split('@')[0] || message.key.remoteJid.split('@')[0]}\nitem1.X-ABLabel:Ponsel\nEND:VCARD`
            }
          },
          participant: "0@s.whatsapp.net"
        };
      }

      const fkontak = createFakeContact(m);

      const pingStartTime = Date.now();

      const uptime = process.uptime();
      const days = Math.floor(uptime / (3600 * 24));
      const hours = Math.floor((uptime % (3600 * 24)) / 3600);
      const minutes = Math.floor((uptime % 3600) / 60);
      const seconds = Math.floor(uptime % 60);

      const githubUrl = "https://github.com/abongothomas89-netizen/Thomas254";

      const pingTime = Date.now() - pingStartTime;

      const text = `
`.trim();

      await sock.sendMessage(
        jid,
        {
          text,
          contextInfo: {
            mentionedJid: sender ? [sender] : [],
            externalAdReply: {
              title: `🤖 ${getBotName()} Uptime`,
              body: `${days}d ${hours}h ${minutes}m ${seconds}s • Ping: ${pingTime}ms`,
              mediaType: 1,
              thumbnail: getWishbotThumbBuffer(),
              sourceUrl: githubUrl,
              mediaUrl: githubUrl,
              renderLargerThumbnail: true
            },
          },
        },
        { quoted: fkontak }
      );

    } catch (err) {
      console.error("❌ [UP] Command error:", err.message || err);
      try {
        await sock.sendMessage(
          m.key.remoteJid,
          {
            text: ``,
            contextInfo: {
              externalAdReply: {
                title: `${getBotName()} Uptime`,
                body: "Bot is online",
                mediaType: 1,
                thumbnail: getWishbotThumbBuffer(),
                sourceUrl: "https://github.com/abongothomas89-netizen/Thomas254"
              }
            }
          },
          { quoted: m }
        );
      } catch (sendError) {
        console.error("❌ [UP] Failed to send fallback:", sendError.message);
      }
    }
  },
};
