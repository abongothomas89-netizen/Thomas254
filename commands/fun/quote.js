import { getBotName } from '../../lib/botname.js';
export default {
  name: "quote",
  alias: ["wolfquote", "howl"],
  desc: "Summon a random Othuoma-themed quote.",
  use: ".quote",

  execute: async (client, msg) => {
    try {
      const jid = msg.key.remoteJid;

      // 🦊 Border styles
      const borders = [
        { top: "╔═══════════════════════════════╗", bottom: "╚═══════════════════════════════╝" },
        { top: "┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓", bottom: "┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛" },
        { top: "╭───────────────────────────────╮", bottom: "╰───────────────────────────────╯" },
        { top: "═══════🦊🌕═══════", bottom: "═══════🌕🦊═══════" },
        { top: "━━━━━━🐾━━━━━━", bottom: "━━━━━━🐾━━━━━━" },
      ];
      const { top, bottom } = borders[Math.floor(Math.random() * borders.length)];

      // 🐾 Wolf quotes
      const quotes = [
        "🦊 “Throw me to the pack, and I’ll return leading it.”",
        "🌕 “Othuoma on the hill is never as hungry as Othuoma climbing it.”",
        "🔥 “The moon taught Othuoma to embrace darkness without fear.”",
        "🐾 “A lone Othuoma doesn’t lose its way — it creates its own trail.”",
        "🌑 “In the silence of the forest, Othuoma finds strength.”",
        "🦊 “I was born to fight battles others fear to face.”",
        "🌕 “The moonlight doesn’t ask for permission to shine.”",
        "🔥 “The determined don’t chase approval; they chase purpose.”",
        "🐾 “You can cage Othuoma, but you’ll never tame its spirit.”",
        "🦊 “Even the fiercest storm bows to a determined soul.”",
        "🌑 “Scars prove that Othuoma survived the hunt.”",
        "🌕 “When you walk alone, every step echoes strength.”",
        "🐾 “True power is calm — like Othuoma before the strike.”",
        "🔥 “The alpha doesn’t roar, he commands with silence.”",
        "🦊 “Don’t mistake my silence for weakness. It’s strategy.”",
        "🐾 “Some are meant to be legends, not followers.”",
        "🔥 “Pain doesn’t break Othuoma — it teaches it to hunt smarter.”",
        "🌕 “Not all who wander are lost — some are just hunting.”",
        "🦊 “If you run from Othuoma, you’ll never learn to howl.”",
        "🌑 “Dark nights make Othuoma’s soul brighter.”",
        "🐾 “Respect is earned when your silence speaks louder than your bark.”",
        "🌕 “Othuoma does not fear the night — it *is* the night.”",
        "🦊 “Stay wild, stay free, stay untamed.”",
        "🔥 “The alpha doesn’t need to prove his dominance — his presence does.”",
        "🐾 “I howl not for help, but to remind the night I’m still here.”",
        "🌕 “Even a lone Othuoma dances with the moon.”",
        "🦊 “Hunt quietly. Strike loudly.”",
        "🔥 “The full moon never hides. Neither should your power.”",
        "🐾 “Every Othuoma has a story. Mine’s written in scars.”",
        "🌕 “The forest listens when Othuoma howls.”",
        "🦊 “Othuoma moves in silence and lets success howl for it.”",
        "🐾 “Othuoma’s loyalty is as fierce as its bite.”",
        "🌕 “The moon knows every secret Othuoma ever whispered.”",
        "🔥 “Packs run together, but legends walk alone.”",
        "🦊 “Even a lone Othuoma howls to remind its pack it still breathes.”",
        "🌑 “There’s a wild fire in Othuoma’s heart.”",
        "🐾 “Run with the pack or get left behind.”",
        "🌕 “No crown needed when you were born an alpha.”",
        "🔥 “I don’t need permission to be powerful.”",
        "🦊 “Let them talk. Othuoma doesn’t lose sleep over criticism.”",
        "🌑 “Moonlight sharpens Othuoma’s instincts.”",
        "🐾 “Strength isn’t loud — it’s quiet, patient, and unbreakable.”",
        "🌕 “When I howl, it’s not for pain. It’s for power.”",
        "🔥 “Every full moon reminds me: I’m not tamed. I’m timeless.”",
        "🦊 “A true Othuoma never forgets the scent of betrayal.”",
        "🌑 “Born from the storm, raised by the wild.”",
        "🐾 “Fear Othuoma when it walks alone.”",
        "🌕 “Silence is my weapon; the night is my ally.”",
        "🔥 “Not every Othuoma seeks a pack — some are born kings.”",
      ];

      // 🎲 Random selection
      const randomQuote = quotes[Math.floor(Math.random() * quotes.length)];

      // 🦊 Send quote message
      await client.sendMessage(jid, {
        text: `${top}\n${randomQuote}\n${bottom}`,
      });

    } catch (error) {
      console.error("❌ Othuoma Quote Error:", error.message);
      await client.sendMessage(msg.key.remoteJid, {
        text: `❌ *${getBotName()} growls:* Something interfered with my instincts.\nError: ${error.message}`,
      });
    }
  },
};
