import os from "os";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { exec as _execCb } from "child_process";
import { promisify } from "util";
const _execAsync = promisify(_execCb);
import { getCurrentMenuStyle } from "./menustyle.js";
import { setLastMenu, getAllFieldsStatus } from "../menus/menuToggles.js";
import { getBotName as _getBotName } from '../../lib/botname.js';
import { getPlatformInfo } from '../../lib/platformDetect.js';
import { getOwnerName as _menuGetOwnerName } from '../../lib/menuHelper.js';
import { getTimezoneFromPhone } from '../../lib/phoneTimezone.js';
import { generateWAMessageFromContent } from 'wolfsocket';
import { getWishbotLogoBuffer } from '../../lib/menuMedia.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// December = Christmas season (snow/tree decorations in the menu).
function isChristmasSeason(date = new Date()) {
  return date.getMonth() === 11;
}

function plainTextMenu(botName) {
  return `🤖 *${botName} MENU*\n\n` +
    `🏠 *Group:* .groupmenu\n🎨 *Menus:* .menumenu\n⬇️ *Downloaders:* .downloadmenu\n` +
    `🎵 *Music:* .musicmenu\n🤖 *AI:* .aimenu\n🎮 *Games:* .gamesmenu\n` +
    `🛠️ *Tools:* .toolsmenu\n👑 *Owner:* .ownermenu\n\nType a command to use it, e.g. *.play <song>*`;
}


let _cachedMenuImage = null;
let _cachedMenuImageTime = 0;
let _cachedMenuGif = null;
let _cachedMenuGifMp4 = null;
let _menuGifConversionInProgress = false;
const CACHE_TTL = 10 * 60 * 1000;

async function getMenuMedia() {
  const now = Date.now();
  const customGif = path.join(process.cwd(), 'data', 'wishbot_menu_custom.gif');
  const customImg = path.join(process.cwd(), 'data', 'wishbot_menu_custom.jpg');
  // Legacy custom-image filenames from before the WISHBOT rebrand.
  const legacyCustomGif = path.join(process.cwd(), 'data', 'foxybot_menu_custom.gif');
  const legacyCustomImg = path.join(process.cwd(), 'data', 'foxybot_menu_custom.jpg');
  const gifPath1  = path.join(__dirname, "media", "wishbot.gif");
  const gifPath2  = path.join(__dirname, "../media/wishbot.gif");
  const imgPath3  = path.join(__dirname, "media", "wishbot.png");
  const imgPath4  = path.join(__dirname, "../media/wishbot.png");
  const imgPath5  = path.join(__dirname, "media", "wishbot.jpg");
  const imgPath6  = path.join(__dirname, "../media/wishbot.jpg");

  const gifPath = fs.existsSync(customGif) ? customGif
    : fs.existsSync(legacyCustomGif) ? legacyCustomGif
    : fs.existsSync(gifPath1) ? gifPath1
    : fs.existsSync(gifPath2) ? gifPath2
    : null;

  const loadImage = (p, mime) => {
    if (!_cachedMenuImage || (now - _cachedMenuImageTime > CACHE_TTL)) {
      try { _cachedMenuImage = fs.readFileSync(p); _cachedMenuImageTime = now; } catch {}
    }
    return { type: 'image', buffer: _cachedMenuImage, mimetype: mime };
  };

  if (fs.existsSync(customImg)) {
    return loadImage(customImg, 'image/jpeg');
  }
  if (fs.existsSync(legacyCustomImg)) {
    return loadImage(legacyCustomImg, 'image/jpeg');
  }

  if (gifPath) {
    if (!_cachedMenuGif || (now - _cachedMenuImageTime > CACHE_TTL)) {
      try {
        _cachedMenuGif = fs.readFileSync(gifPath);
        _cachedMenuGifMp4 = null;
        _cachedMenuImageTime = now;
        if (!_menuGifConversionInProgress) {
          _menuGifConversionInProgress = true;
          const tmpDir = path.join(process.cwd(), 'tmp');
          if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
          const tmpMp4 = path.join(tmpDir, 'menu_gif_cached.mp4');
          _execAsync(`ffmpeg -y -i "${gifPath}" -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" -c:v libx264 -pix_fmt yuv420p -preset fast -crf 23 -movflags +faststart -an "${tmpMp4}"`, { timeout: 25000 })
            .then(() => {
              try { _cachedMenuGifMp4 = fs.readFileSync(tmpMp4); } catch {}
              try { fs.unlinkSync(tmpMp4); } catch {}
            })
            .catch(() => {})
            .finally(() => { _menuGifConversionInProgress = false; });
        }
      } catch {}
    }
    return { type: 'gif', buffer: _cachedMenuGif, mp4Buffer: _cachedMenuGifMp4 };
  }

  const imgPath = fs.existsSync(imgPath3) ? imgPath3
    : fs.existsSync(imgPath4) ? imgPath4
    : fs.existsSync(imgPath5) ? imgPath5
    : fs.existsSync(imgPath6) ? imgPath6
    : null;

  if (imgPath) {
    const isPng = imgPath.endsWith('.png');
    return loadImage(imgPath, isPng ? 'image/png' : 'image/jpeg');
  }

  const logo = await getWishbotLogoBuffer();
  if (logo) return { type: 'image', buffer: logo, mimetype: 'image/jpeg' };
  return null;
}

export function invalidateMenuImageCache() {
  _cachedMenuImage = null;
  _cachedMenuGif = null;
  _cachedMenuGifMp4 = null;
  _cachedMenuImageTime = 0;
}

export default {
  name: "menu",
  description: "Shows the Othuoma Tech Command Center in various styles",
  async execute(sock, m, args) {
    const jid = m.key.remoteJid;
    let style = 1;
    try { style = getCurrentMenuStyle() || 1; } catch (e) { console.error('❌ [MENU] style read failed, using style 1:', e.message); }
    try { setLastMenu(style); } catch {}
    if (style !== 1) {
      // Only style 1 is implemented in this command; never send nothing.
      console.log(`[MENU] style ${style} not implemented here, falling back to style 1`);
      style = 1;
    }
    let finalCaption = '';

    try {
      switch (style) {

        case 1: {
          const currentBotName = _getBotName();

          const createFakeContact = (message) => {
            const jid = message.key.participant?.split('@')[0] || message.key.remoteJid.split('@')[0];
            return {
              key: { remoteJid: "status@broadcast", fromMe: false, id: "WISH-X" },
              message: {
                contactMessage: {
                  displayName: currentBotName,
                  vcard: `BEGIN:VCARD\nVERSION:3.0\nN:Sy;Bot;;;\nFN:${currentBotName}\nitem1.TEL;waid=${jid}:${jid}\nitem1.X-ABLabel:Ponsel\nEND:VCARD`
                }
              },
              participant: "0@s.whatsapp.net"
            };
          };
          const fkontak = createFakeContact(m);

          await sock.sendMessage(jid, { text: `⚡ ${currentBotName} menu loading...`, _skipChannelMode: true }, { quoted: m });
          await new Promise(resolve => setTimeout(resolve, 800));


          const createFadedEffect = (text) => {
            const fadeChars = ['\u200D', '\u200C', '\u2060', '\uFEFF'];
            const initialFade = Array.from({ length: 90 }, (_, i) => fadeChars[i % fadeChars.length]).join('');
            return `${initialFade}${text}`;
          };

          const createReadMoreEffect = (text1, text2) => {
            const invisibleChars = ['\u200E','\u200F','\u200B','\u200C','\u200D','\u2060','\uFEFF'];
            const invisibleString = Array.from({ length: 550 }, (_, i) => invisibleChars[i % invisibleChars.length]).join('');
            return `${text1}${invisibleString}\n${text2}`;
          };

          const getBotMode = () => {
            try {
              const possiblePaths = [
                './bot_mode.json',
                path.join(__dirname, 'bot_mode.json'),
                path.join(__dirname, '../bot_mode.json'),
                path.join(__dirname, '../../bot_mode.json'),
                path.join(__dirname, '../../../bot_mode.json'),
                path.join(__dirname, '../commands/owner/bot_mode.json'),
              ];
              for (const modePath of possiblePaths) {
                if (fs.existsSync(modePath)) {
                  try {
                    const modeData = JSON.parse(fs.readFileSync(modePath, 'utf8'));
                    if (modeData.mode) {
                      let displayMode;
                      switch(modeData.mode.toLowerCase()) {
                        case 'public':       displayMode = '🌍 Public'; break;
                        case 'silent':       displayMode = '🔇 Silent'; break;
                        case 'private':      displayMode = '🔒 Private'; break;
                        case 'group-only':   displayMode = '👥 Group Only'; break;
                        case 'maintenance':  displayMode = '🛠️ Maintenance'; break;
                        default:             displayMode = `⚙️ ${modeData.mode.charAt(0).toUpperCase() + modeData.mode.slice(1)}`;
                      }
                      return displayMode;
                    }
                  } catch (parseError) {}
                }
              }
              if (global.BOT_MODE) return global.BOT_MODE === 'silent' ? '🔇 Silent' : '🌍 Public';
              if (global.mode)     return global.mode === 'silent' ? '🔇 Silent' : '🌍 Public';
              if (process.env.BOT_MODE) return process.env.BOT_MODE === 'silent' ? '🔇 Silent' : '🌍 Public';
            } catch (error) {}
            return '🌍 Public';
          };

          const getOwnerName = () => {
            try {
              const botSettingsPaths = [
                './bot_settings.json',
                path.join(__dirname, 'bot_settings.json'),
                path.join(__dirname, '../bot_settings.json'),
                path.join(__dirname, '../../bot_settings.json'),
              ];
              for (const settingsPath of botSettingsPaths) {
                if (fs.existsSync(settingsPath)) {
                  try {
                    const settingsData = fs.readFileSync(settingsPath, 'utf8');
                    const settings = JSON.parse(settingsData);
                    if (settings.ownerName && settings.ownerName.trim() !== '') return settings.ownerName.trim();
                  } catch (parseError) {}
                }
              }
              const ownerPath = path.join(__dirname, '../../owner.json');
              if (fs.existsSync(ownerPath)) {
                const ownerInfo = JSON.parse(fs.readFileSync(ownerPath, 'utf8'));
                if (ownerInfo.owner   && ownerInfo.owner.trim()   !== '') return ownerInfo.owner.trim();
                if (ownerInfo.number  && ownerInfo.number.trim()  !== '') return ownerInfo.number.trim();
                if (ownerInfo.phone   && ownerInfo.phone.trim()   !== '') return ownerInfo.phone.trim();
                if (ownerInfo.contact && ownerInfo.contact.trim() !== '') return ownerInfo.contact.trim();
                if (Array.isArray(ownerInfo) && ownerInfo.length > 0) {
                  return typeof ownerInfo[0] === 'string' ? ownerInfo[0] : 'Othuoma';
                }
              }
              if (global.OWNER_NAME) return global.OWNER_NAME;
              if (global.owner)      return global.owner;
              if (process.env.OWNER_NUMBER) return process.env.OWNER_NUMBER;
            } catch (error) {}
            return 'Othuoma';
          };

          const getBotPrefix = () => {
            try {
              const botSettingsPaths = [
                './bot_settings.json',
                path.join(__dirname, 'bot_settings.json'),
                path.join(__dirname, '../bot_settings.json'),
                path.join(__dirname, '../../bot_settings.json'),
              ];
              for (const settingsPath of botSettingsPaths) {
                if (fs.existsSync(settingsPath)) {
                  try {
                    const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
                    if (settings.prefix && settings.prefix.trim() !== '') return settings.prefix.trim();
                  } catch (parseError) {}
                }
              }
              if (global.prefix)        return global.prefix;
              if (process.env.PREFIX)   return process.env.PREFIX;
            } catch (error) {}
            return '.';
          };

          const getBotVersion = () => {
            try {
              if (global.VERSION) return global.VERSION;
              if (global.version) return global.version;
              if (process.env.VERSION) return process.env.VERSION;
              const ownerPath = path.join(__dirname, '../../owner.json');
              if (fs.existsSync(ownerPath)) {
                const ownerInfo = JSON.parse(fs.readFileSync(ownerPath, 'utf8'));
                if (ownerInfo.version && ownerInfo.version.trim() !== '') return ownerInfo.version.trim();
              }
              const botSettingsPaths = [
                './bot_settings.json',
                path.join(__dirname, '../../bot_settings.json'),
              ];
              for (const settingsPath of botSettingsPaths) {
                if (fs.existsSync(settingsPath)) {
                  try {
                    const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
                    if (settings.version && settings.version.trim() !== '') return settings.version.trim();
                  } catch (parseError) {}
                }
              }
            } catch (error) {}
            return '1.1.6';
          };

          const now = new Date();
          let _tz = globalThis._timezone || 'UTC';
          let currentTime, currentDate;
          try {
            currentTime = now.toLocaleTimeString('en-US', { hour12: true, hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: _tz });
            currentDate = now.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: _tz });
          } catch { _tz = 'UTC'; currentTime = now.toUTCString(); currentDate = now.toDateString(); }

          const ownerName = getOwnerName();
          const botPrefix = getBotPrefix();
          const botVersion = getBotVersion();
          const botMode = getBotMode();
          const deploymentPlatform = getPlatformInfo();

          const formatUptime = (seconds) => {
            const hours = Math.floor(seconds / 3600);
            const minutes = Math.floor((seconds % 3600) / 60);
            const secs = Math.floor(seconds % 60);
            if (hours > 0) return `${hours}h ${minutes}m ${secs}s`;
            if (minutes > 0) return `${minutes}m ${secs}s`;
            return `${secs}s`;
          };

          const getRAMUsage = () => {
            try {
              const mem = process.memoryUsage();
              const used = mem.heapUsed / 1024 / 1024;
              const total = mem.heapTotal / 1024 / 1024;
              const percent = Math.round((used / total) * 100);
              const barLength = 10;
              const filledBars = Math.round((percent / 100) * barLength);
              const memBar = '█'.repeat(filledBars) + '░'.repeat(barLength - filledBars);
              const systemTotal = os.totalmem() / 1024 / 1024 / 1024;
              const systemUsed = (os.totalmem() - os.freemem()) / 1024 / 1024 / 1024;
              const systemPercent = Math.round((systemUsed / systemTotal) * 100);
              return {
                bar: memBar, percent,
                usedMB: Math.round(used), totalMB: Math.round(total),
                systemPercent,
                systemUsedGB: Math.round(systemUsed * 100) / 100,
                systemTotalGB: Math.round(systemTotal * 100) / 100
              };
            } catch {
              return { bar: '░░░░░░░░░░', percent: 0, usedMB: 0, totalMB: 0, systemPercent: 0, systemUsedGB: 0, systemTotalGB: 0 };
            }
          };

          const ramUsage = getRAMUsage();

          const isXmas = isChristmasSeason();
          // Snow on structural lines ONLY — never on plain command rows
          const snow = isXmas ? '❄️ ' : '';
          const tree = isXmas ? '🎄' : '⧭';
          const gift = isXmas ? '🎁' : '◆';

          let infoSection = `┌─${tree} \`${currentBotName}\`
├${gift} Owner: ${ownerName}
├${gift} Mode: ${botMode}
├${gift} Prefix: [ ${botPrefix} ]
├${gift} Version: ${botVersion}
├${gift} Platform: ${deploymentPlatform.icon} ${deploymentPlatform.name}
├${gift} Status: ${deploymentPlatform.status}
├${gift} Uptime: ${formatUptime(process.uptime())}
├${gift} RAM: ${ramUsage.bar} ${ramUsage.percent}%
├${gift} Memory: ${ramUsage.usedMB}MB / ${ramUsage.totalMB}MB
└─${tree}⊷`;

          const fadedInfoSection = createFadedEffect(infoSection);

          const footerLine = isXmas
            ? `❄️ *POWERED BY Othuoma Tech* ❄️\n🎄 *Merry Christmas* 🎄`
            : `🤖 *POWERED BY Othuoma Tech* 🤖`;

          // ── commandsText: ${snow} ONLY on openers, sub-headers, closers ──
          const commandsText = `${snow}┌─⧭⊷ *🏠 GROUP MANAGEMENT*
${snow}├◆ *🛡️ ADMIN & MODERATION*
├◆  • add
├◆  • promote
├◆  • promoteall
├◆  • demote
├◆  • demoteall
├◆  • kick
├◆  • kickall
├◆  • ban
├◆  • unban
├◆  • ex
├◆  • clearbanlist
├◆  • warn
├◆  • resetwarn
├◆  • setwarn
├◆  • warnings
├◆  • mute
├◆  • unmute
├◆  • gctime
├◆  • antileave
├◆  • antilink
├◆  • addbadword
├◆  • removebadword
├◆  • listbadword
├◆  • welcome
├◆  • goodbye
├◆  • leave
├◆  • creategroup
${snow}├◆ *🚫 AUTO-MODERATION*
├◆  • antisticker
├◆  • antiimage
├◆  • antivideo
├◆  • antiaudio
├◆  • antimention
├◆  • antistatusmention
├◆  • antigrouplink
├◆  • antidemote
├◆  • antipromote
├◆  • antibadword
├◆  • antigroupcall
├◆  • antispam
${snow}├◆ *📊 GROUP INFO & TOOLS*
├◆  • groupinfo
├◆  • grouplink
├◆  • tagadmin
├◆  • tagall
├◆  • hidetag
├◆  • link
├◆  • invite
├◆  • revoke
├◆  • setdesc
├◆  • fangtrace
├◆  • getgpp
├◆  • togstatus (gstatus)
├◆  • theme
├◆  • wallpaper
├◆  • pin
├◆  • unpin
├◆  • mutechat
├◆  • unmutechat
├◆  • archive
├◆  • unarchive
├◆  • table
├◆  • carousel
├◆  • getparticipants
├◆  • listonline
├◆  • listinactive
├◆  • approveall
├◆  • rejectall
├◆  • stickerpack
├◆  • disp
${snow}└─⧭⊷

${snow}┌─⧭⊷ *🎨 MENU COMMANDS*
├◆  • menu
├◆  • menustyle
├◆  • togglemenuinfo
├◆  • setmenuimage
├◆  • restoremenuimage
${snow}└─⧭⊷

${snow}┌─⧭⊷ *👑 OWNER CONTROLS*
${snow}├◆ *⚡ CORE MANAGEMENT*
├◆  • setbotname
├◆  • resetbotname
├◆  • setowner
├◆  • resetowner
├◆  • setprefix
├◆  • prefix
├◆  • iamowner
├◆  • about
├◆  • owner
├◆  • block
├◆  • unblock
├◆  • blockdetect
├◆  • blockall
├◆  • unblockall
├◆  • silent
├◆  • anticall
├◆  • mode
├◆  • setpp
├◆  • setfooter
├◆  • repo
├◆  • pair
├◆  • antidelete
├◆  • antideletestatus
├◆  • antiedit
├◆  • chatbot
├◆  • shutdown
├◆  • broadcast
${snow}├◆ *📡 CHANNEL MODE*
├◆  • setchannel
├◆  • resetchannel
${snow}├◆ *🔄 SYSTEM & MAINTENANCE*
├◆  • restart
├◆  • workingreload
├◆  • reloadenv
├◆  • getsettings
├◆  • setsetting
├◆  • test
├◆  • disk
├◆  • hostip
├◆  • findcommands
├◆  • latestupdates
├◆  • platform
├◆  • deploy
├◆  • debugchat
${snow}├◆ *🔒 PRIVACY CONTROLS*
├◆  • online
├◆  • privacy
├◆  • receipt
├◆  • profilepic
├◆  • viewer
├◆  • lastseen
${snow}└─⧭⊷

${snow}┌─⧭⊷ *💲PROWLPAY / M-PESA*
${snow}├◆ *SETUP*
├◆  pay setkey <key>
├◆  pay create channel *<label>|<method>|<account>*
├◆  pay channel list
├◆  pay setchannel <n>
${snow}├◆ *💳PAYMENT*
├◆  pay <phone> <amount>
${snow}└─⧭⊷

${snow}┌─⧭⊷ *🖥️ CPANEL*
├◆  • setlink
├◆  • setkey
├◆  • nestconfig
├◆  • createuser
├◆  • createpanel
├◆  • createunlimited
├◆  • setpayment
├◆  • prompt
├◆  • cpanelmenu
${snow}└─⧭⊷

${snow}┌─⧭⊷ *👥 SUDO*
├◆  • addsudo
├◆  • delsudo
├◆  • listsudo
├◆  • getsudo
├◆  • checksudo
├◆  • clearsudo
├◆  • sudomode
├◆  • sudoinfo
├◆  • mysudo
├◆  • sudodebug
├◆  • linksudo
${snow}└─⧭⊷

${snow}┌─⧭⊷ *⚙️ AUTOMATION*
├◆  • autoread
├◆  • autotyping
├◆  • autorecording
├◆  • autoreact
├◆  • autoreactstatus
├◆  • autoviewstatus
├◆  • autobio
├◆  • autorec
├◆  • reactowner
${snow}└─⧭⊷

${snow}┌─⧭⊷ *✨ GENERAL UTILITIES*
${snow}├◆ *🔍 INFO & SEARCH*
├◆  • alive
├◆  • ping
├◆  • ping2
├◆  • time
├◆  • uptime
├◆  • define
├◆  • remind
├◆  • sessioninfo
├◆  • genmusic
├◆  • genlyrics
├◆  • news
├◆  • covid
├◆  • weather
├◆  • wiki
├◆  • translate
├◆  • iplookup
├◆  • getip
├◆  • getpp
├◆  • getgpp
├◆  • prefixinfo
├◆  • platform
├◆  • onwhatsapp
├◆  • country
${snow}├◆ *🔗 CONVERSION & MEDIA*
├◆  • shorturl
├◆  • url
├◆  • fetch
├◆  • qrencode
├◆  • take
├◆  • imgbb
├◆  • tiktok
├◆  • twitter
├◆  • tgsticker
├◆  • save
├◆  • screenshot
├◆  • inspect
├◆  • toimage
├◆  • tosticker
├◆  • toaudio
├◆  • tovoice
├◆  • tts
├◆  • trebleboost
├◆  • jarvis
├◆  • topdf
├◆  • extractpdf
├◆  • toword
├◆  • extractword
├◆  • toexcel
├◆  • extractexcel
├◆  • toppt
├◆  • extractppt
${snow}├◆ *📇 CONTACT TOOLS*
├◆  • vcf
├◆  • viewvcf
├◆  • vv
├◆  • vv2
${snow}└─⧭⊷

${snow}┌─⧭⊷ *🎵 MUSIC & MEDIA*
├◆  • play
├◆  • song
├◆  • call
├◆  • vcall
├◆  • endcall
├◆  • video
├◆  • videodoc
├◆  • lyrics
├◆  • videeo
├◆  • shazam
├◆  • spotify
${snow}└─⧭⊷

${snow}┌─⧭⊷ *⬇️ MEDIA DOWNLOADS*
├◆  • tiktok
├◆  • instagram
├◆  • facebook
├◆  • snapchat
├◆  • apk
├◆  • yts
├◆  • ytplay
├◆  • mp3
├◆  • dlmp3
├◆  • yta3
├◆  • ytplaydoc
├◆  • mp4
├◆  • dlmp4
├◆  • ytmp3
├◆  • ytv
├◆  • ytmp4
├◆  • ytvdoc
├◆  • videodl
├◆  • playlist
├◆  • mediafire
${snow}└─⧭⊷

${snow}┌─⧭⊷ *🤖 AI COMMANDS*
${snow}├◆ *💬 MAJOR AI MODELS*
├◆  • gpt
├◆  • chatgpt
├◆  • gemini
├◆  • cohere
├◆  • copilot
├◆  • bing
├◆  • bard
├◆  • claudeai
├◆  • grok
├◆  • groq
├◆  • blackbox
├◆  • mistral
├◆  • metai
├◆  • perplexity
├◆  • qwenai
├◆  • ilama
├◆  • venice
├◆  • wormgpt
├◆  • deepseek
├◆  • chatbot
${snow}├◆ *🧠 OPEN SOURCE AI*
├◆  • falcon     • wizard
├◆  • vicuna     • zephyr
├◆  • mixtral    • dolphin
├◆  • phi        • nous
├◆  • openchat   • orca
├◆  • codellama  • solar
├◆  • starcoder  • yi
├◆  • internlm   • chatglm
├◆  • nemotron   • neural
├◆  • openhermes • command
├◆  • tinyllama  • replitai
${snow}├◆ *🎨 AI GENERATION*
├◆  • imagine
├◆  • imagegen
├◆  • flux
├◆  • analyze
├◆  • suno
├◆  • speechwriter
├◆  • humanizer
├◆  • summarize
├◆  • totext
├◆  • removebg
├◆  • enlarger
├◆  • erase
├◆  • vision
${snow}├◆ *🎬 AI TOOLS*
├◆  • videogen
├◆  • aiscanner
├◆  • aimenu
├◆  • brandlogo
├◆  • companylogo
├◆  • logoai
${snow}└─⧭⊷

${snow}┌─⧭⊷ *🎬 AI VIDEO EFFECTS*
├◆  • tigervideo
├◆  • introvideo
├◆  • lightningpubg
├◆  • lovevideo
├◆  • videogen
${snow}└─⧭⊷

${snow}┌─⧭⊷ *🖼️ IMAGE TOOLS*
├◆  • image
├◆  • imagegen
├◆  • imagine
├◆  • anime
├◆  • art
├◆  • real
├◆  • remini
├◆  • vision
${snow}└─⧭⊷

${snow}┌─⧭⊷ *🏆 SPORTS*
├◆  • football
├◆  • matchstats
├◆  • sportsnews
├◆  • teamnews
├◆  • basketball
├◆  • cricket
├◆  • f1
├◆  • nfl
├◆  • mma
├◆  • tennis
├◆  • baseball
├◆  • hockey
├◆  • golf
├◆  • sportsmenu
${snow}└─⧭⊷

${snow}┌─⧭⊷ *🛡️ ETHICAL HACKING*
├◆  • whois
├◆  • dnslookup
├◆  • subdomain
├◆  • reverseip
├◆  • geoip
├◆  • portscan
├◆  • headers
├◆  • traceroute
├◆  • asnlookup
├◆  • shodan
├◆  • pinghost
├◆  • latency
├◆  • sslcheck
├◆  • tlsinfo
├◆  • openports
├◆  • firewallcheck
├◆  • maclookup
├◆  • bandwidthtest
├◆  • securityheaders
├◆  • wafdetect
├◆  • robotscheck
├◆  • sitemap
├◆  • cmsdetect
├◆  • techstack
├◆  • cookiescan
├◆  • redirectcheck
├◆  • xsscheck
├◆  • sqlicheck
├◆  • csrfcheck
├◆  • clickjackcheck
├◆  • directoryscan
├◆  • exposedfiles
├◆  • misconfigcheck
├◆  • cvecheck
├◆  • hashidentify
├◆  • hashcheck
├◆  • bcryptcheck
├◆  • passwordstrength
├◆  • leakcheck
├◆  • metadata
├◆  • filehash
├◆  • malwarecheck
├◆  • urlscan
├◆  • phishcheck
├◆  • nmap
├◆  • ipinfo
├◆  • nglattack
├◆  • securitymenu
${snow}└─⧭⊷

${snow}┌─⧭⊷ *🕵️ STALKER COMMANDS*
├◆  • wachannel
├◆  • tiktokstalk
├◆  • twitterstalk
├◆  • ipstalk
├◆  • igstalk
├◆  • npmstalk
├◆  • gitstalk
├◆  • stalkermenu
${snow}└─⧭⊷

${snow}┌─⧭⊷ *🎨 LOGO DESIGN STUDIO*
├◆  • goldlogo
├◆  • silverlogo
├◆  • platinumlogo
├◆  • chromelogo
├◆  • diamondlogo
├◆  • bronzelogo
├◆  • steelogo
├◆  • copperlogo
├◆  • titaniumlogo
├◆  • firelogo
├◆  • icelogo
├◆  • iceglowlogo
├◆  • lightninglogo
├◆  • rainbowlogo
├◆  • sunlogo
├◆  • moonlogo
├◆  • dragonlogo
├◆  • phoenixlogo
├◆  • wizardlogo
├◆  • crystallogo
├◆  • darkmagiclogo
├◆  • shadowlogo
├◆  • smokelogo
├◆  • bloodlogo
├◆  • neonlogo
├◆  • glowlogo
├◆  • gradientlogo
├◆  • matrixlogo
├◆  • aqualogo
├◆  • logomenu
${snow}└─⧭⊷

${snow}┌─⧭⊷ *🐙 GITHUB COMMANDS*
├◆  • gitclone
├◆  • gitinfo
├◆  • repanalyze
├◆  • zip
├◆  • update
├◆  • repo
${snow}└─⧭⊷

${snow}┌─⧭⊷ *🌸 ANIME COMMANDS*
├◆  • animemenu
├◆  • awoo
├◆  • bully
├◆  • cringe
├◆  • cry
├◆  • cuddle
├◆  • dance
├◆  • glomp
├◆  • highfive
├◆  • hug
├◆  • kill
├◆  • kiss
├◆  • lick
├◆  • megumin
├◆  • neko
├◆  • nom
├◆  • pat
├◆  • shinobu
├◆  • trap
├◆  • trap2
├◆  • waifu
├◆  • wink
├◆  • yeet
${snow}└─⧭⊷

${snow}┌─⧭⊷ *🎮 GAMES*
├◆  • coinflip
├◆  • dare
├◆  • dice
├◆  • emojimix 😂 😭
├◆  • joke
├◆  • quiz
├◆  • tetris
├◆  • truth
${snow}└─⧭⊷

${snow}┌─⧭⊷ *🎭 FUN & TOOLS*
├◆  • bf
├◆  • gf
├◆  • couple
├◆  • gay
├◆  • getjid
├◆  • device
├◆  • movie
├◆  • trailer
├◆  • readsite
├◆  • goodmorning
├◆  • goodnight
├◆  • channelstatus
├◆  • hack
${snow}└─⧭⊷

${snow}┌─⧭⊷ *⚡ QUICK COMMANDS*
├◆  • p
├◆  • up
${snow}└─⧭⊷

${snow}┌─⧭⊷ *✨ EPHOTO TEXT EFFECTS*
${snow}├◆ *💡 NEON & GLOW*
├◆  • neon
├◆  • colorfulglow
├◆  • advancedglow
├◆  • neononline
├◆  • blueneon
├◆  • neontext
├◆  • neonlight
├◆  • greenneon
├◆  • greenlightneon
├◆  • blueneonlogo
├◆  • galaxyneon
├◆  • retroneon
├◆  • multicolorneon
├◆  • hackerneon
├◆  • devilwings
├◆  • glowtext
├◆  • blackpinkneon
├◆  • neonglitch
├◆  • colorfulneonlight
${snow}├◆ *🧊 3D TEXT EFFECTS*
├◆  • wooden3d
├◆  • cubic3d
├◆  • wooden3donline
├◆  • water3d
├◆  • cuongthi3d
├◆  • text3d
├◆  • graffiti3d
├◆  • silver3d
├◆  • style3d
├◆  • metal3d
├◆  • ruby3d
├◆  • birthday3d
├◆  • metallogo3d
├◆  • pig3d
├◆  • avengers3d
├◆  • hologram3d
├◆  • gradient3d
├◆  • stone3d
├◆  • space3d
├◆  • sand3d
├◆  • gradienttext3d
├◆  • lightbulb3d
├◆  • snow3d
├◆  • papercut3d
├◆  • underwater3d
├◆  • shinymetallic3d
├◆  • gradientstyle3d
├◆  • beach3d
├◆  • crack3d
├◆  • wood3d
├◆  • americanflag3d
├◆  • christmas3d
├◆  • nigeriaflag3d
├◆  • christmassnow3d
├◆  • goldenchristmas3d
├◆  • decorativemetal3d
├◆  • colorfulpaint3d
├◆  • glossysilver3d
├◆  • balloon3d
├◆  • comic3d
${snow}├◆ *📋 MENU:* ephotomenu
${snow}└─⧭⊷

${footerLine}`;

          finalCaption = createReadMoreEffect(fadedInfoSection, commandsText);

          let media = null;
          try { media = await getMenuMedia(); } catch (e) { console.error('❌ [MENU] media failed, sending text menu:', e.message); }
          if (!media) {
            await sock.sendMessage(jid, { text: finalCaption }, { quoted: fkontak });
            return;
          }
          if (media.type === 'gif' && media.mp4Buffer) {
            await sock.sendMessage(jid, { video: media.mp4Buffer, gifPlayback: true, caption: finalCaption, mimetype: "video/mp4" }, { quoted: fkontak });
          } else if (media.type === 'url') {
            await sock.sendMessage(jid, { image: { url: media.url }, caption: finalCaption, mimetype: "image/jpeg" }, { quoted: fkontak });
          } else {
            await sock.sendMessage(jid, { image: media.buffer, caption: finalCaption, mimetype: media.mimetype || "image/jpeg" }, { quoted: fkontak });
          }

          break;
        }

        // Other cases remain unchanged
        // case 2, case 3, case 4, case 5 ...
      }

      console.log(`\x1b[32m✅ Menu sent\x1b[0m`);

    } catch (err) {
      console.error("❌ [MENU] ERROR:", err);
      // Always give the user a menu, even if the styled one blew up.
      try {
        await sock.sendMessage(jid, { text: finalCaption || plainTextMenu(_getBotName()) }, { quoted: m });
      } catch (fallbackErr) {
        console.error("❌ [MENU] fallback menu also failed:", fallbackErr);
        await sock.sendMessage(jid, { text: plainTextMenu('WISHBOT') }, { quoted: m }).catch(() => {});
      }
    }
  },
};
