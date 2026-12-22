import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'events';
import {
  parseCallArgs, ensureCallSurface, startSongCall, endSongCall,
  isCallActive, defaultDialer, normalizeUserJid,
} from '../lib/callPlayer.js';

function fakeSock() {
  const sock = new EventEmitter();
  sock.ev = new EventEmitter();
  sock.ws = new EventEmitter();
  sock.ws.isOpen = true;
  sock.user = { id: '254136114450:5@s.whatsapp.net' };
  sock.authState = { creds: { me: { id: '254136114450:5@s.whatsapp.net' } } };
  sock.getUSyncDevices = async () => [];
  sock.assertSessions = async () => true;
  sock.sendNode = async () => {};
  sock.generateMessageTag = () => 'tag';
  sock.groupMetadata = async () => ({});
  sock.signalRepository = {
    lidMapping: { getPNForLID: async () => '254700000001@s.whatsapp.net' },
    encryptMessage: async () => ({}),
    decryptMessage: async () => Buffer.alloc(0),
  };
  return sock;
}

function fakeVoip(record) {
  class FakePlayer extends EventEmitter {
    play(resource) {
      record.played.push(resource);
      setImmediate(() => this.emit('stateChange', {}, { status: 'playing' }));
    }
    stop() { record.stopped = true; }
  }
  class FakeCall extends EventEmitter {
    constructor() { super(); this.state = { status: 'ringing' }; }
    subscribe(player) { record.subscribed.push(player); }
    async hangup() { record.hungUp = true; this.state.status = 'ended'; }
  }
  return {
    CallStatus: { Active: 'active', Ended: 'ended' },
    AudioPlayerStatus: { Idle: 'idle', Playing: 'playing' },
    VideoPlayerStatus: { Idle: 'idle', Playing: 'playing' },
    createUdpDialer: () => 'udp-dialer',
    createCallManager(sock, options) {
      record.managerOptions = options;
      return {
        on() {},
        async place(jid, opts) {
          record.placed = { jid, opts };
          const call = new FakeCall();
          record.call = call;
          setImmediate(() => {
            call.state.status = 'active';
            call.emit('stateChange', {}, { status: 'active' });
          });
          return call;
        },
      };
    },
    createAudioPlayer: () => new FakePlayer(),
    createVideoPlayer: () => new FakePlayer(),
    createAudioResource: (file) => ({ kind: 'audio', file }),
    createVideoResource: (file, opts) => ({ kind: 'video', file, opts }),
  };
}

const fakeDeps = {
  novaSearch: async (q) => [{ title: `Song: ${q}`, url: 'https://youtube.com/watch?v=60ItHLz5WEA' }],
  novaDownload: async (url, mode) => ({
    buffer: mode === 'video'
      ? Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypmp42'), Buffer.alloc(20_000)])
      : Buffer.concat([Buffer.from('ID3'), Buffer.alloc(20_000)]),
    title: 'Alan Walker - Faded',
  }),
};

test('parseCallArgs defaults target to sender, query is the song', () => {
  const sock = fakeSock();
  const msg = { key: { remoteJid: '254700000002@s.whatsapp.net', fromMe: false } };
  assert.deepEqual(parseCallArgs(['faded'], msg, sock),
    { targetJid: '254700000002@s.whatsapp.net', query: 'faded' });
});

test('parseCallArgs supports number and mention targets', () => {
  const sock = fakeSock();
  const msg = { key: { remoteJid: '123@g.us', participant: '254700000002@s.whatsapp.net' } };
  assert.deepEqual(parseCallArgs(['254700000009', 'faded', 'remix'], msg, sock),
    { targetJid: '254700000009@s.whatsapp.net', query: 'faded remix' });
  const mentionMsg = {
    key: { remoteJid: '123@g.us', participant: '254700000002@s.whatsapp.net' },
    message: { extendedTextMessage: { contextInfo: { mentionedJid: ['254700000007:3@s.whatsapp.net'] } } },
  };
  assert.deepEqual(parseCallArgs(['@254700000007', 'faded'], mentionMsg, sock),
    { targetJid: '254700000007@s.whatsapp.net', query: 'faded' });
});

test('normalizeUserJid strips device and rejects groups', () => {
  assert.equal(normalizeUserJid('2547:9@s.whatsapp.net'), '2547@s.whatsapp.net');
  assert.equal(normalizeUserJid('123@g.us'), null);
});

test('ensureCallSurface shims only getStatus and friends', () => {
  const sock = fakeSock();
  ensureCallSurface(sock);
  assert.equal(typeof sock.getStatus, 'function');
  assert.equal(sock.getStatus(), 'open');
  sock.ev.emit('connection.update', { connection: 'close' });
  assert.equal(sock.getStatus(), 'close');
  assert.equal(typeof sock.signalRepository.migrateSession, 'function');
  assert.equal(typeof sock.signalRepository.lidMapping.storeLIDPNMappings, 'function');
});

test('defaultDialer is udp for Android identity, env overrides', () => {
  const old = { ...process.env };
  delete process.env.CALL_DIALER; delete process.env.BOT_BROWSER;
  assert.equal(defaultDialer(), 'udp');
  process.env.BOT_BROWSER = 'ubuntu';
  assert.equal(defaultDialer(), 'node-datachannel');
  process.env.CALL_DIALER = 'udp';
  assert.equal(defaultDialer(), 'udp');
  process.env = old;
});

test('startSongCall places voice call, plays audio, endSongCall hangs up', async () => {
  const sock = fakeSock();
  const record = { played: [], subscribed: [] };
  const started = await startSongCall(sock, '254700000002@s.whatsapp.net', 'faded',
    { voip: fakeVoip(record), deps: fakeDeps });
  assert.equal(started.title, 'Alan Walker - Faded');
  assert.deepEqual(record.placed, { jid: '254700000002@s.whatsapp.net', opts: { video: false } });
  assert.equal(record.played.length, 1);
  assert.equal(record.played[0].kind, 'audio');
  assert.match(record.played[0].file, /song\.mp3$/);
  assert.equal(isCallActive(), true);
  await assert.rejects(
    startSongCall(sock, '254700000002@s.whatsapp.net', 'faded', { voip: fakeVoip(record), deps: fakeDeps }),
    /already in progress/);
  assert.equal(await endSongCall(), true);
  assert.equal(record.hungUp, true);
  assert.equal(isCallActive(), false);
});

test('startSongCall video places video call with audio+video resources', async () => {
  const sock = fakeSock();
  const record = { played: [], subscribed: [] };
  const started = await startSongCall(sock, '254700000002@s.whatsapp.net', 'faded',
    { video: true, voip: fakeVoip(record), deps: fakeDeps });
  assert.equal(started.video, true);
  assert.deepEqual(record.placed.opts, { video: true });
  assert.deepEqual(record.played.map((r) => r.kind), ['audio', 'video']);
  assert.equal(record.played[1].opts.width, 1280);
  assert.equal(await endSongCall(), true);
});
