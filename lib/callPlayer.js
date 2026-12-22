// lib/callPlayer.js — voice/video call song playback for WISHBOT.
//
// .call <song>  : places a 1:1 WhatsApp voice call and plays the song into it
// .vcall <song> : same, as a video call playing the NovaPlay mp4
// .endcall      : hangs up
//
// Stack: baileys-voip (the engine sila-baileys' voip helper wraps) loaded
// lazily on first call, so normal bot operation never touches it. The bot
// socket stays wolfsocket — baileys ^7.2.0 is installed only because
// baileys-voip peer-depends on it and imports its utils; it is never used
// as the bot socket. FFmpeg must be on PATH (or FFMPEG_PATH, or the
// optional ffmpeg-static package) to decode the song into the call.
//
// Audio choice (tested 2026-12-22, "Alan Walker - Faded"): NovaPlay mp3 is
// 128kbps/48kHz and its mp4 audio track is also 128kbps AAC/44.1kHz, so the
// mp3 is the best/fastest source for a voice call (call audio is 16kHz).
// Video uses NovaPlay mp4 720p, re-encoded to 1280x720 by baileys-voip.
//
// Dialer: the bot pairs with an Android browser identity by default
// (index.js Browsers.android unless BOT_BROWSER=ubuntu), and
// Android-identity sessions get call relays the node-datachannel dialer
// cannot reach, so the default dialer is "udp" for Android identity and
// "node-datachannel" for ubuntu identity. Override with CALL_DIALER=udp or
// CALL_DIALER=node-datachannel (takes effect on bot restart).

import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { createRequire } from 'module';
import { novaSearch, novaDownload, validateNovaMedia } from './novaplayApi.js';

const require = createRequire(import.meta.url);

let active = null; // { sock, handle, targetJid, title, video, startedAt, cleanup }
const managers = new WeakMap(); // sock -> baileys-voip CallManager
const cooldowns = new Map(); // senderJid -> timestamp
let ffmpegChecked = false;

export function isCallActive() {
  return !!active;
}

export function activeCallInfo() {
  if (!active) return null;
  return {
    targetJid: active.targetJid,
    title: active.title,
    video: active.video,
    startedAt: active.startedAt,
  };
}

// ── JID helpers ─────────────────────────────────────────────────────────────

export function normalizeUserJid(jid) {
  if (!jid || typeof jid !== 'string') return null;
  const [user, server] = jid.trim().split('@');
  const cleanUser = (user || '').split(':')[0];
  if (!cleanUser) return null;
  if (server === 'g.us' || server === 'broadcast' || server === 'newsletter') return null;
  return `${cleanUser}@${server || 's.whatsapp.net'}`;
}

export function senderJidOf(sock, msg) {
  if (msg?.key?.fromMe) return normalizeUserJid(sock?.user?.id);
  const raw = msg?.key?.participant || msg?.key?.remoteJid;
  return normalizeUserJid(raw);
}

// Parse ".call [@user|number] <song...>" — target defaults to the sender,
// so in a group the sender gets a 1:1 call. A leading number is only taken
// as the target when a song query follows it, so ".call 2547..." alone is
// treated as a (bad) song query, not a silent call with no song.
export function parseCallArgs(args, msg, sock) {
  const mentioned =
    msg?.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0] || null;
  let rest = [...(args || [])];
  let targetJid = null;

  if (mentioned) {
    targetJid = normalizeUserJid(mentioned);
    rest = rest.filter((a) => !/^@?\d{7,15}$/.test(String(a).replace('+', '')));
  } else if (rest.length > 1) {
    const first = String(rest[0]).replace(/^@/, '').replace(/^\+/, '');
    if (/^\d{7,15}$/.test(first)) {
      targetJid = `${first}@s.whatsapp.net`;
      rest = rest.slice(1);
    }
  }
  if (!targetJid) targetJid = senderJidOf(sock, msg);
  return { targetJid, query: rest.join(' ').trim() };
}

// A LID sender has no phone number in the JID; resolve it so the call goes
// to the real number. Never guess a number from the LID value itself.
async function resolveTargetJid(sock, jid) {
  if (!jid) return null;
  if (!jid.endsWith('@lid')) return jid;
  try {
    const pn = await sock?.signalRepository?.lidMapping?.getPNForLID?.(jid);
    const normalized = normalizeUserJid(pn);
    if (normalized && normalized.endsWith('@s.whatsapp.net')) return normalized;
  } catch {}
  return jid; // baileys-voip can address LID users directly
}

// ── Socket surface shim ─────────────────────────────────────────────────────
// wolfsocket 1.0.1 already exposes getUSyncDevices, assertSessions, sendNode,
// generateMessageTag, authState.creds, signalRepository.{lidMapping,
// encryptMessage,decryptMessage,migrateSession}, ws, ev, groupMetadata and
// onUnexpectedError. The one piece baileys-voip needs that it lacks is
// getStatus(). Shim only what is missing; never overwrite existing methods.
export function ensureCallSurface(sock) {
  if (!sock || typeof sock !== 'object') throw new Error('No WhatsApp socket available.');

  if (typeof sock.getStatus !== 'function') {
    let status = sock.ws?.isOpen ? 'open' : 'connecting';
    try {
      sock.ev?.on?.('connection.update', (update) => {
        if (update?.connection) status = update.connection;
      });
    } catch {}
    sock.getStatus = () => status;
  }
  if (typeof sock.onUnexpectedError !== 'function') {
    sock.onUnexpectedError = (err, where) =>
      console.error(`[call] unexpected error${where ? ` (${where})` : ''}:`, err?.message || err);
  }
  const sr = sock.signalRepository;
  if (sr) {
    if (typeof sr.migrateSession !== 'function') sr.migrateSession = async () => {};
    if (sr.lidMapping && typeof sr.lidMapping.storeLIDPNMappings !== 'function') {
      sr.lidMapping.storeLIDPNMappings = async () => {};
    }
  }

  const missing = [];
  for (const name of ['getUSyncDevices', 'assertSessions', 'sendNode', 'generateMessageTag']) {
    if (typeof sock[name] !== 'function') missing.push(name);
  }
  if (!sock.authState?.creds) missing.push('authState.creds');
  if (!sr?.lidMapping || typeof sr.encryptMessage !== 'function') {
    missing.push('signalRepository.lidMapping/encryptMessage');
  }
  if (!sock.ws || typeof sock.ws.on !== 'function') missing.push('ws.on');
  if (!sock.ev || typeof sock.ev.on !== 'function') missing.push('ev.on');
  if (missing.length) {
    throw new Error(
      `This socket cannot place calls (missing ${missing.join(', ')}). ` +
        'The bot socket library may have changed; calls need a Baileys-7-style socket.'
    );
  }
  return sock;
}

// ── FFmpeg ──────────────────────────────────────────────────────────────────

async function ensureFfmpeg() {
  if (ffmpegChecked) return;
  if (!process.env.FFMPEG_PATH) {
    try {
      const staticPath = require('ffmpeg-static');
      if (staticPath && fs.existsSync(staticPath)) process.env.FFMPEG_PATH = staticPath;
    } catch {}
  }
  const bin = process.env.FFMPEG_PATH || 'ffmpeg';
  await new Promise((resolve, reject) => {
    execFile(bin, ['-version'], { timeout: 10_000 }, (err) => {
      if (err) {
        reject(new Error(
          'FFmpeg is not available on this host, so call playback cannot decode the song. ' +
            'Install FFmpeg (Heroku: the ffmpeg buildpack already in app.json) or set FFMPEG_PATH.'
        ));
      } else resolve();
    });
  });
  ffmpegChecked = true;
}

// ── baileys-voip loading / manager ──────────────────────────────────────────

export function defaultDialer() {
  const env = (process.env.CALL_DIALER || '').trim().toLowerCase();
  if (env === 'udp' || env === 'node-datachannel' || env === 'browser') return env;
  // Android-identity sessions (the bot default) need the UDP dialer.
  return process.env.BOT_BROWSER === 'ubuntu' ? 'node-datachannel' : 'udp';
}

async function loadVoip(injected) {
  if (injected) return injected;
  try {
    return await import('baileys-voip');
  } catch (err) {
    if (err?.code === 'ERR_MODULE_NOT_FOUND' || err?.code === 'MODULE_NOT_FOUND') {
      throw new Error(
        'Call packages are not installed on this host (baileys-voip / baileys / node-datachannel). ' +
          'Redeploy so the host installs the updated package.json, then try again.'
      );
    }
    throw new Error(`Failed to load the call engine: ${err?.message || err}`);
  }
}

async function getManager(sock, voip, injected) {
  let manager = managers.get(sock);
  if (manager) return manager;
  const dialer = defaultDialer();
  let options = {};
  if (dialer === 'udp') {
    if (typeof voip.createUdpDialer !== 'function') throw new Error('This baileys-voip version has no UDP dialer.');
    options = { dialRelay: voip.createUdpDialer() };
  } else if (dialer === 'browser') {
    if (typeof voip.createBrowserDatachannelDialer !== 'function') throw new Error('This baileys-voip version has no browser dialer.');
    options = { dialRelay: voip.createBrowserDatachannelDialer() };
  } else if (!injected) {
    try {
      await import('node-datachannel');
    } catch {
      throw new Error(
        'node-datachannel is not installed on this host. Redeploy so the host installs the updated package.json, ' +
          'or set CALL_DIALER=udp.'
      );
    }
  }
  manager = voip.createCallManager(sock, options);
  if (typeof manager.on === 'function') {
    manager.on('error', (err) => console.error('[call] manager error:', err?.message || err));
  }
  managers.set(sock, manager);
  return manager;
}

// ── Media ───────────────────────────────────────────────────────────────────

async function fetchSongFile(query, video, deps) {
  const search = deps?.novaSearch || novaSearch;
  const download = deps?.novaDownload || novaDownload;
  let ytUrl = query;
  let title = query;
  if (!/^https?:\/\//i.test(query)) {
    const results = await search(query, 1);
    if (!results?.length) throw new Error(`No song found for "${query}".`);
    ytUrl = results[0].url;
    title = results[0].title || query;
  }
  const quality = video ? Number(process.env.CALL_VIDEO_QUALITY) || 720 : undefined;
  const media = await download(ytUrl, video ? 'video' : 'audio', quality);
  if (!media?.buffer || !validateNovaMedia(media.buffer, video ? 'video' : 'audio')) {
    throw new Error('NovaPlay returned invalid media for that song. Try another one.');
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wishbot-call-'));
  const file = path.join(dir, video ? 'song.mp4' : 'song.mp3');
  fs.writeFileSync(file, media.buffer);
  return {
    file,
    title: media.title || title,
    cleanup: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} },
  };
}

// ── Call lifecycle ──────────────────────────────────────────────────────────

function waitForActive(call, voip, timeoutMs) {
  const activeStatus = voip.CallStatus?.Active || 'active';
  const endedStatus = voip.CallStatus?.Ended || 'ended';
  const statusOf = () => call.state?.status || call.status;
  return new Promise((resolve, reject) => {
    if (statusOf() === activeStatus) return resolve();
    if (statusOf() === endedStatus) return reject(new Error('Call ended before it was answered.'));
    let settled = false;
    const timer = setTimeout(() => finish(new Error('Call was not answered in time.')), timeoutMs);
    if (timer.unref) timer.unref();
    function cleanup() {
      clearTimeout(timer);
      try { call.off?.('stateChange', onState); } catch {}
      try { call.off?.('error', onError); } catch {}
    }
    function finish(err) {
      if (settled) return;
      settled = true;
      cleanup();
      if (err) reject(err); else resolve();
    }
    function onState(_from, to) {
      const status = to?.status || statusOf();
      if (status === activeStatus) finish();
      else if (status === endedStatus) finish(new Error('Call ended before it was answered (declined or busy).'));
    }
    function onError(err) {
      finish(new Error(`Call failed while ringing: ${err?.message || err}`));
    }
    call.on('stateChange', onState);
    call.on('error', onError);
  });
}

/**
 * Place a 1:1 call to targetJid and play the NovaPlay song/video into it.
 * Resolves once the call is answered and playback has started.
 * opts: { video, ringingTimeoutMs, voip (test injection), deps (test injection) }
 */
export async function startSongCall(sock, targetJid, query, opts = {}) {
  if (active) {
    const who = active.targetJid?.split('@')[0];
    throw new Error(`A call is already in progress (${active.title} → ${who}). Use .endcall first.`);
  }
  const video = !!opts.video;
  const target = await resolveTargetJid(sock, normalizeUserJid(targetJid));
  if (!target) throw new Error('Could not work out who to call. Use .call <song> in DM, or .call @user <song>.');
  // Note: when the owner runs the bot on their own number and sends .call
  // from that number, target == the bot number. That is the main test path:
  // the linked device places the call and the owner's phone rings. If
  // WhatsApp rejects a self-call, the error is reported in chat as-is.

  ensureCallSurface(sock);
  if (!opts.voip) await ensureFfmpeg();
  const voip = await loadVoip(opts.voip);

  const song = await fetchSongFile(query, video, opts.deps);
  let call;
  let player;
  let videoPlayer;
  try {
    const manager = await getManager(sock, voip, !!opts.voip);
    call = await manager.place(target, { video });

    player = voip.createAudioPlayer({ behaviors: { noSubscriber: 'pause' } });
    if (video) videoPlayer = voip.createVideoPlayer({ behaviors: { noSubscriber: 'pause' } });

    const entry = {
      sock, targetJid: target, title: song.title, video,
      startedAt: Date.now(), cleanup: song.cleanup, handle: null,
    };
    active = entry;
    globalThis.__wishbotCallActive = true;

    let finished = false;
    const finish = async (hangup) => {
      if (finished) return;
      finished = true;
      if (active === entry) active = null;
      globalThis.__wishbotCallActive = false;
      for (const p of [player, videoPlayer]) { try { p?.stop?.(); } catch {} }
      if (hangup) { try { await call.hangup?.(); } catch {} }
      song.cleanup();
    };
    entry.finish = finish;
    entry.handle = { call, player, videoPlayer, hangup: () => finish(true) };

    const endedStatus = voip.CallStatus?.Ended || 'ended';
    call.on?.('stateChange', (_from, to) => {
      if ((to?.status || call.state?.status) === endedStatus) finish(false);
    });
    call.on?.('error', (err) => console.error('[call] call error:', err?.message || err));

    // Hang up when the song finishes (audio player goes idle after playing).
    const idle = voip.AudioPlayerStatus?.Idle || 'idle';
    const playing = voip.AudioPlayerStatus?.Playing || 'playing';
    let started = false;
    player.on?.('stateChange', (_from, to) => {
      if (to?.status === playing) started = true;
      else if (to?.status === idle && started) finish(true);
    });
    player.on?.('error', (err) => {
      console.error('[call] audio error:', err?.message || err);
      finish(true);
    });
    if (videoPlayer) {
      const vIdle = voip.VideoPlayerStatus?.Idle || 'idle';
      const vPlaying = voip.VideoPlayerStatus?.Playing || 'playing';
      let vStarted = false;
      videoPlayer.on?.('stateChange', (_from, to) => {
        if (to?.status === vPlaying) vStarted = true;
        else if (to?.status === vIdle && vStarted) finish(true);
      });
      videoPlayer.on?.('error', (err) => {
        console.error('[call] video error:', err?.message || err);
        finish(true);
      });
    }

    await waitForActive(call, voip, opts.ringingTimeoutMs || 45_000);

    // Build resources only once answered, so FFmpeg does not decode while ringing.
    const resource = voip.createAudioResource(song.file, {});
    call.subscribe(player);
    player.play(resource);
    if (videoPlayer) {
      const videoResource = voip.createVideoResource(song.file, {
        width: 1280, height: 720, fps: 30, bitrate: 1_800_000,
      });
      call.subscribe(videoPlayer);
      videoPlayer.play(videoResource);
    }
    return { targetJid: target, title: song.title, video };
  } catch (err) {
    if (active?.cleanup === song.cleanup) {
      active = null;
      globalThis.__wishbotCallActive = false;
    }
    try { await call?.hangup?.(); } catch {}
    song.cleanup();
    throw err;
  }
}

export async function endSongCall() {
  if (!active) return false;
  const entry = active;
  await entry.finish(true);
  return true;
}

// ── Command gate / cooldown ─────────────────────────────────────────────────

export function checkCallCooldown(senderJid) {
  const seconds = Number(process.env.CALL_COOLDOWN_SECONDS);
  const cooldownMs = (Number.isFinite(seconds) && seconds >= 0 ? seconds : 30) * 1000;
  if (!senderJid || cooldownMs === 0) return 0;
  const last = cooldowns.get(senderJid) || 0;
  const left = cooldownMs - (Date.now() - last);
  return left > 0 ? Math.ceil(left / 1000) : 0;
}

export function markCallCooldown(senderJid) {
  if (senderJid) cooldowns.set(senderJid, Date.now());
}

export function isCallAllowed(sock, msg, extra) {
  if (process.env.CALL_PUBLIC === 'true') return true;
  if (msg?.key?.fromMe) return true;
  try { if (extra?.isOwner?.()) return true; } catch {}
  try { if (extra?.isSudo?.()) return true; } catch {}
  const owner = (process.env.OWNER_NUMBER || '').replace(/\D/g, '');
  const sender = senderJidOf(sock, msg)?.split('@')[0];
  return !!owner && sender === owner;
}
