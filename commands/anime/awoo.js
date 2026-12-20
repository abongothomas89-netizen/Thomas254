import { sendAnime } from '../../lib/animeReaction.js';

export default {
  name: "awoo",
  alias: ["howl"],
  desc: "Anime awoo / Othuoma-themed howl reaction",
  category: "Anime",
  usage: ".awoo",
  async execute(sock, m) {
    return sendAnime(sock, m, "awoo", ({ sender, target, tag }) => `🤖 *AWOO!* 🤖\nOthuoma answers the moon 🌙✨`);
  },
};
