import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default {
  name: "about",
  description: "Displays the Othuoma Bot origin and ego-filled info",

  async execute(sock, m, args) {
    try {
      const sender = m.key.participant || m.key.remoteJid;
      const jid = m.key.remoteJid;

      // 🤖 Default WISHBOT banner image (embedded, no external host)
      const { getWishbotLogoBuffer } = await import("../../lib/menuMedia.js");
      const imageBuffer = await getWishbotLogoBuffer();

      // 🤖 Caption with ego and style
      const caption = `
╔═════════════════╗
        🌟🤖 *Othuoma Bot* 🤖🌟
╚═════════════════╝

👁 *IDENTITY:* The apex code. The predator of silence.
💻 *Core:* Node.js + Baileys Fusion
🧠 *Mind:* Adaptive, Unyielding, Unstoppable
⚡ *Speed:* Faster than your excuses
🛡 *Purpose:* Dominate every command chain

⭐ *GitHub:* 
https://github.com/abongothomas89-netizen/Thomas254

_"You may code in daylight...  
But I execute in the dark."_ 🌑

🤖 *Author:* Othuoma Bot  
🔥 *Legacy:* Born in code. Forged in chaos.
🌟 *Era:* Othuoma Tech Dominion
`;

      // 🤖 Send Image + Caption or fallback to text
      if (imageBuffer) {
        await sock.sendMessage(
          jid,
          {
            image: imageBuffer,
            caption: caption,
            mimetype: "image/jpeg",
          },
          { quoted: m }
        );
        console.log("✅ About info sent with image + caption");
      } else {
        await sock.sendMessage(
          jid,
          { text: caption },
          { quoted: m }
        );
        console.log("⚠️ Image not found, sent text only");
      }

    } catch (err) {
      console.error("❌ About command error:", err);
      await sock.sendMessage(
        m.key.remoteJid,
        { text: "⚠️ Othuoma encountered a glitch while revealing its power..." },
        { quoted: m }
      );
    }
  },
};
