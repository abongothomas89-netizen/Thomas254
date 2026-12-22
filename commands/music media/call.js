import {
  parseCallArgs, startSongCall, senderJidOf,
  checkCallCooldown, markCallCooldown, isCallAllowed, isCallActive,
} from '../../lib/callPlayer.js';

export default {
  name: 'call',
  aliases: ['callplay', 'songcall'],
  category: 'music',
  description: 'Voice-call you and play a song in the call (NovaPlay)',

  async execute(sock, msg, args, prefix, extra) {
    const chatId = msg.key.remoteJid;
    const p = prefix || '.';
    const reply = (text) => sock.sendMessage(chatId, { text }, { quoted: msg });

    if (!isCallAllowed(sock, msg, extra)) {
      return reply('❌ *Owner Only Command*\n\nCalls are owner/sudo only. Set CALL_PUBLIC=true on the host to allow everyone.');
    }

    const { targetJid, query } = parseCallArgs(args, msg, sock);
    if (!query) {
      return reply(
        `┌─⧭⊷ 📞 *CALL PLAY*\n│\n` +
        `├◆ *${p}call <song>*\n│  └⊷ Voice-calls you and plays the song\n` +
        `├◆ *${p}call @user <song>*\n│  └⊷ Call that user with the song\n` +
        `├◆ *${p}call <number> <song>*\n│  └⊷ Call that number with the song\n` +
        `├◆ *${p}vcall <song>*\n│  └⊷ Video call with the video\n` +
        `├◆ *${p}endcall*\n│  └⊷ Hang up\n│\n` +
        `└─⧭⊷ Example: *${p}call faded* — then answer the call`
      );
    }
    if (isCallActive()) {
      return reply(`📞 A call is already in progress. Use *${p}endcall* first.`);
    }
    const sender = senderJidOf(sock, msg);
    const wait = checkCallCooldown(sender);
    if (wait > 0) return reply(`⏳ Call cooldown — try again in ${wait}s.`);

    markCallCooldown(sender);
    await reply(`📞 Calling ${targetJid.split('@')[0]} with *${query}*…\nAnswer the call and the song will play. *${p}endcall* hangs up.`);
    try {
      const started = await startSongCall(sock, targetJid, query, { video: false });
      await reply(`🎵 Now playing in call: *${started.title}*\nUse *${p}endcall* to hang up.`);
    } catch (err) {
      console.error('[call]', err?.message || err);
      await reply(`❌ Call failed: ${err?.message || err}`);
    }
  },
};
