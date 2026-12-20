// ====== commands/ai/wish.js ======
// This is a thin "glue" file — it registers the ?wish command with the
// bot's command loader and forwards all execution to the real implementation
// inside lib/wishai.js (wishCommandHandler).
//
// Keeping the command logic in lib/wishai.js means:
//   • index.js can call WishAI.command() directly without going through the
//     command loader (needed for the AI DM assistant, which intercepts
//     free-form messages, not prefixed commands).
//   • This file stays tiny — just the metadata the loader needs.
//
// Owner-only: only the bot owner (and sudo users, enforced inside
// wishCommandHandler) can run ?wish sub-commands.
//
// Sub-commands handled by wishCommandHandler (all via ?wish <sub>):
//   on / enable     — turn Wish AI on
//   off / disable   — turn Wish AI off
//   name <name>     — rename the AI assistant
//   block <jid>     — silence Wish AI in a specific chat
//   unblock <jid>   — re-enable Wish AI in a specific chat
//   allow <gid>     — allow Wish AI to respond in a group
//   deny  <gid>     — remove a group from the allowed list
//   chats / list    — show silenced chats and active groups
//   status / stats  — show full AI stats
//   clear           — delete all stored conversation memory
//   (no args)       — show the status card / help menu

import WishAI from '../../lib/wishai.js';

export default {
  name: "wish",
  aliases: ["wishai"],
  description: "Toggle Othuoma AI assistant on/off and manage chat controls",
  ownerOnly: true,

  // `args`  — words after the command (e.g. ["on"] for "?wish on")
  // `PREFIX` — the current command prefix (e.g. "?")
  async execute(sock, m, args, PREFIX) {
    return WishAI.command(sock, m, args, PREFIX);
  },
};
