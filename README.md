# WISHBOT

WISHBOT is a self-contained Node.js WhatsApp bot project. It runs its local application entry point (`index.js`) and does not download the original remote ZIP at startup. The project is version **7.1.1** and requires Node.js 22.

## Install and run

```sh
npm install
npm start
```

The bot can use a QR/pairing login or restore credentials from `SESSION_ID`. For Heroku, use the included `Procfile` and set any deployment variables in Config Vars. `SESSION_ID` is optional when using QR/pairing login; do not put a live session value in this repository.

[![Deploy to Heroku](https://www.herokucdn.com/deploy/button.svg)](https://www.heroku.com/deploy?template=https://github.com/abongothomas89-netizen/Thomas254)

The button uses this repo's root `app.json`: paste your whole
Base64 `SESSION_ID` value (no prefix, no quotes, no spaces) when Heroku
asks; `OWNER_NUMBER` defaults to `254136114450`.

## Session format and security

The canonical session identifier is plain Base64-encoded JSON credentials with **no custom prefix** — paste the whole value with no quotes and no spaces. Base64 is an encoding, **not encryption**. The session JSON contains WhatsApp credentials and must be treated as a secret. For compatibility the parser still accepts legacy prefixed sessions from earlier deployments (including the old Othuoma/FOXY/WOLF forms, case-insensitively) and raw JSON.

The WhatsApp auth state is persisted by `lib/authState.js` using the existing SQLite/file-store behavior and Baileys `BufferJSON` serialization. Session files, environment files, SQLite databases, and the `.session_id_hash` fingerprint are ignored by Git. The fingerprint is SHA-256; old first-64-character fingerprint files are upgraded in place without invalidating an unchanged session.

Set `SESSION_ID` as a deployment secret, not in source code, README content, shell history, or a committed `.env` file. The bot's pairing flow and reconnect behavior remain in the local application code.

## Configuration

Common deployment variables include:

- `SESSION_ID` — optional plain Base64 JSON session value, no prefix, no quotes, no spaces.
- `OWNER_NUMBER` — owner WhatsApp number in international format without `+`.
- `BOT_PREFIX` — command prefix; defaults to `.`.
- `BOT_NAME` — display name; defaults to `WISHBOT`.
- `DATABASE_URL` — optional PostgreSQL connection string; SQLite remains available.
- `GITHUB_REPOSITORY` — optional `owner/repo` or GitHub URL used by the `.repo` command.
- `GITHUB_TOKEN` — optional GitHub token for reading private-repository metadata; keep it in deployment secrets.
- API credentials for optional integrations should be supplied only as environment variables, including `WOLF_API_KEY`, `WOLVAREX_API_KEY`, `WOLVAREX_MUSIC_KEY`, `WORMGPT_API_KEY`, `PEXELS_API_KEY`, `FREEIMAGE_API_KEY`, `IMGBB_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `YOUTUBE_API_KEY`, and `OMDB_API_KEY`. Never commit credential values.

## Call song playback

- `.call <song>` — places a 1:1 WhatsApp voice call to you and plays the
  song into the call (NovaPlay search/download, best available audio).
  `.call @user <song>` or `.call <number> <song>` calls that person instead.
- `.vcall <song>` — same as a video call, playing the NovaPlay 720p video.
- `.endcall` (alias `.stopcall`) — hangs up. Playback also hangs up when
  the song ends, and only one call runs at a time.

Calls are owner/sudo only by default (set `CALL_PUBLIC=true` to allow
everyone) with a 30-second per-user cooldown (`CALL_COOLDOWN_SECONDS`).
They need FFmpeg on the host (the Heroku ffmpeg buildpack is already in
`app.json`) and the `baileys-voip` / `baileys` / `node-datachannel`
packages in `package.json`, installed on redeploy. The bot socket itself
stays wolfsocket; `baileys` is present only as baileys-voip's peer.

Dialer: the bot pairs with an Android browser identity by default, which
needs the UDP call dialer, so that is the automatic default. If calls ring
but carry no audio, set `CALL_DIALER=node-datachannel` (or `udp` to force
the other way) and restart. Note the telephone audio effect is now
`.telephone` / `.phone` — `.call` means call playback.

## Updating the bot

The owner-only update command is retained, but the former external update gateway and embedded distribution key have been removed. It performs no automatic update at startup. If an owner deliberately uses the update command, configure `UPDATE_REPO` (and the appropriate GitHub token for a private repository) or `UPDATE_ZIP_URL`; otherwise the updater has no remote source and does not download code.

## Pairing and community

The WISHBOT pairing site lives in its own private repository,
[`abongothomas89-netizen/wishbotpair`](https://github.com/abongothomas89-netizen/wishbotpair).
Deploy that repo separately (e.g. on SadeNet: root directory = repo root,
install `npm install`, start `npm start`, `OWNER_NUMBER` optional — it
defaults to `254136114450`), then open its URL to pair by pairing code or
QR. Your `SESSION_ID` is sent by WhatsApp only to the number that paired —
pair the owner number and it is dropped to the owner — and is also shown
once on the site as a backup. See that repo's README for deploy steps.

- [WhatsApp group](https://chat.whatsapp.com/JUBpCKJhYXL4A1dHBxlnzr?s=cl&p=a&iam=2)
- [Othuoma Bot Soteck WhatsApp channel](https://whatsapp.com/channel/0029Vb9dWxU2ZjCuXrboQn0Y)

WhatsApp group/channel participation is user-controlled: people open the links and choose Join or Follow. The bot cannot silently join or follow on someone else's behalf.

## Testing

Run the dependency-free parser tests with `npm test`. The tests cover plain Base64 canonical sessions, legacy prefixed formats, raw JSON compatibility, and invalid input. They do not log into WhatsApp or establish a WhatsApp connection.
