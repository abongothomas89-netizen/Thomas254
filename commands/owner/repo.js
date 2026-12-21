import axios from 'axios';
import { getBotName } from '../../lib/botname.js';
import { getWishbotLogoBuffer } from '../../lib/menuMedia.js';
import moment from 'moment-timezone';

// Official public repository shared with users. This is the loader repo;
// internal update mechanisms are configured separately and are not changed here.
const OFFICIAL_REPO_OWNER = 'abongothomas89-netizen';
const OFFICIAL_REPO_NAME = 'WISHBOT-MD';
const OFFICIAL_REPO_URL = `https://github.com/${OFFICIAL_REPO_OWNER}/${OFFICIAL_REPO_NAME}`;
const PAIR_SITE_URL = 'https://wishbotpair.apps.sadenet.tech';
const HEROKU_DEPLOY_URL = `https://www.heroku.com/deploy?template=${OFFICIAL_REPO_URL}`;

async function getRepoImage() {
  const logo = await getWishbotLogoBuffer();
  return logo ? { type: 'buffer', data: logo } : null;
}

export default {
  name: 'repo',
  aliases: ['source', 'github'],
  description: 'Shows the official WISHBOT repository and pair site',

  async execute(sock, m) {
    const jid = m.key.remoteJid;
    const sender = m.key.participant || m.key.remoteJid;

    const img = await getRepoImage();
    const imagePayload = img?.type === 'buffer'
      ? { image: img.data }
      : img?.type === 'url'
        ? { image: { url: img.url } }
        : null;

    let statsText = '';
    try {
      const token = (process.env.GITHUB_TOKEN || '').trim();
      const headers = {
        'User-Agent': 'WISHBOT',
        'Accept': 'application/vnd.github+json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      };
      const { data } = await axios.get(
        `https://api.github.com/repos/${OFFICIAL_REPO_OWNER}/${OFFICIAL_REPO_NAME}`,
        { timeout: 10000, headers }
      );

      const sizeKB = data.size || 0;
      const sizeText = sizeKB > 1024 ? `${(sizeKB / 1024).toFixed(2)} MB` : `${sizeKB} KB`;
      statsText =
        `*Stars:* ${data.stargazers_count || 0}\n` +
        `*Forks:* ${data.forks_count || 0}\n` +
        `*Watchers:* ${data.watchers_count || 0}\n` +
        `*Size:* ${sizeText}\n` +
        `*Updated:* ${moment(data.updated_at).format('DD/MM/YYYY HH:mm')}\n\n`;
    } catch {
      // The official links are still shown if GitHub stats are unavailable
      // (for example, before the repository is created or during an outage).
      statsText = '';
    }

    const txt =
      `*${getBotName()} Repository*\n\n` +
      statsText +
      `*Official repo:*\n${OFFICIAL_REPO_URL}\n\n` +
      `*Pair site:*\n${PAIR_SITE_URL}\n\n` +
      `*Deploy to Heroku:*\n${HEROKU_DEPLOY_URL}\n\n` +
      `_Pair your number on the pair site, then deploy from the official repo with your SESSION_ID. Do not fork — deploy directly from the link above._`;

    const payload = imagePayload
      ? { ...imagePayload, caption: txt, mentions: [sender] }
      : { text: txt, mentions: [sender] };
    await sock.sendMessage(jid, payload, { quoted: m });
  },
};
