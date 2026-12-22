import {
  parseCallArgs, startSongCall, senderJidOf,
  checkCallCooldown, markCallCooldown, isCallAllowed, isCallActive,
} from '../../lib/callPlayer.js';

export default {
  name: 'vcall',
  aliases: ['videocall', 'callvideo'],
  category: 'music',
  description: 'Video-call you and play a song video in the call (NovaPlay 720p)',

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
        `┌─⧭⊷ 📹 *VIDEO CALL PLAY*\n│\n` +
        `├◆ *${p}vcall <song>*\n│  └⊷ Video-calls you and plays the video\n` +
        `├◆ *${p}vcall @user <song>*\n│  └⊷ Video-call that user\n` +
        `├◆ *${p}endcall*\n│  └⊷ Hang up\n│\n` +
        `└─⧭⊷ Example: *${p}vcall faded* — then answer the video call`
      );
    }
    if (isCallActive()) {
      return reply(`📞 A call is already in progress. Use *${p}endcall* first.`);
    }
    const sender = senderJidOf(sock, msg);
    const wait = checkCallCooldown(sender);
    if (wait > 0) return reply(`⏳ Call cooldown — try again in ${wait}s.`);

    markCallCooldown(sender);
    await reply(`📹 Video-calling ${targetJid.split('@')[0]} with *${query}*…\nAnswer the call and the video will play. *${p}endcall* hangs up.`);
    try {
      const started = await startSongCall(sock, targetJid, query, { video: true });
      await reply(`🎬 Now playing in video call: *${started.title}*\nUse *${p}endcall* to hang up.`);
    } catch (err) {
      console.error('[vcall]', err?.message || err);
      await reply(`❌ Video call failed: ${err?.message || err}`);
    }
  },
};
