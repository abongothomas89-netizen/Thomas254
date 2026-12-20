import fs from "fs";
import path from "path";
import axios from "axios";

export default {
  name: "getgpp",
  alias: ["getgrouppic", "wishgetgpp"],
  desc: "Fetch the group's profile picture 🤖",
  category: "utility",
  usage: ".getgpp",

  async execute(sock, m) {
    try {
      const chatId = m.key.remoteJid;

      // Only works in groups
      if (!chatId.endsWith("@g.us")) {
        await sock.sendMessage(chatId, {
          text: "⚠️ This command can only be used in group chats.",
          contextInfo: { stanzaId: m.key.id, participant: m.key.participant, quotedMessage: m.message },
        });
        return;
      }

      // Try to get the group profile picture; if the group has none,
      // fall back to the default WISHBOT banner image.
      let imageBuffer = null;
      let caption = `🤖 Group profile picture retrieved successfully!`;
      try {
        const ppUrl = await sock.profilePictureUrl(chatId, "image");
        const response = await axios.get(ppUrl, { responseType: "arraybuffer" });
        imageBuffer = Buffer.from(response.data);
      } catch {
        const { getWishbotLogoBuffer } = await import("../../lib/menuMedia.js");
        imageBuffer = await getWishbotLogoBuffer();
        caption = `🤖 This group has no profile picture — showing the WISHBOT banner instead.`;
      }

      await sock.sendMessage(chatId, {
        image: imageBuffer,
        caption,
        mimetype: "image/jpeg",
        contextInfo: { stanzaId: m.key.id, participant: m.key.participant, quotedMessage: m.message },
      });

    } catch (error) {
      console.error("🤖 Error in getgpp command:", error);
      await sock.sendMessage(m.key.remoteJid, {
        text: `❌ Failed to retrieve group profile picture!\n\n⚙️ Error: ${error.message}`,
      });
    }
  },
};
