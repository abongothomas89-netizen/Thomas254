import { endSongCall, activeCallInfo, isCallAllowed } from '../../lib/callPlayer.js';

export default {
  name: 'endcall',
  aliases: ['stopcall', 'hangup'],
  category: 'music',
  description: 'Hang up the current call song playback',

  async execute(sock, msg, args, prefix, extra) {
    const chatId = msg.key.remoteJid;
    const reply = (text) => sock.sendMessage(chatId, { text }, { quoted: msg });

    if (!isCallAllowed(sock, msg, extra)) {
      return reply('❌ *Owner Only Command*');
    }
    const info = activeCallInfo();
    if (!info) return reply('📞 No call is in progress.');
    try {
      await endSongCall();
      await reply(`📞 Call ended (${info.title}).`);
    } catch (err) {
      await reply(`❌ Could not end call: ${err?.message || err}`);
    }
  },
};
