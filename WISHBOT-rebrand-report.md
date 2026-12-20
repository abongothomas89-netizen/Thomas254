# WISHBOT full rebrand report

**Date:** 20 December 2026

**Scope:** Full surgery so the bot is WISHBOT everywhere, with no Silent
Wolf / Foxy / Wolf Bot branding in visible copy, internal identifiers, or
filenames — while keeping every external API, package, environment variable,
and stored-data key whose rename would break the bot.

## What changed

- All user-visible branding (menus, replies, banners, docs, deploy page,
  descriptions) now says WISHBOT. The fox emoji mascot was replaced with a
  robot emoji throughout.
- The AI assistant command is now `.wish` (alias `.wishai`); the chatbot
  aliases are `.wishchat` / `.wishbot`. AI trigger phrases now use
  "wish" / "wishbot".
- Files renamed, with every import/reference updated:
  `silentwolf.js` → `wishbotStatus.js`, `lib/wolfai.js` → `lib/wishai.js`,
  `lib/wolfApi.js` → `lib/wishApi.js`,
  `lib/wolfFeatures.js` → `lib/wishFeatures.js`,
  `lib/wolfLogger.js` → `lib/wishLogger.js`,
  `lib/xwolfApi.js` → `lib/wishDownloadApi.js`,
  `commands/ai/wolf.js` → `commands/ai/wish.js`,
  `commands/owner/silent.js` → `commands/owner/ego.js` (command name
  `.silent` kept — it is a feature name, not branding),
  `egg-nodejs-wolfbot.json` → `egg-nodejs-wishbot.json`.
- Internal identifiers renamed consistently (WishAI, WishLogger, wishBtns,
  `_wishSysStats`, etc.).
- Repo links (deploy templates, star/fork buttons, `.zip`, ping/panel
  credits) now point at `abongothomas89-netizen/Thomas254`.
- Menu/logo images: the two tracked PNGs literally said "FOXY BOT", so they
  were removed. The default logo is now `commands/menus/media/wishbot.svg`,
  rendered to JPEG at runtime by `lib/menuMedia.js` (sharp, optional). If
  sharp is unavailable, menus fall back to text instead of failing. A
  user-set custom menu image still takes priority, including one saved
  under the legacy custom-image filename.
- Stale artifacts removed: `WISHBOT-self-contained.zip` (8.9 MB snapshot of
  the old partial rebrand, full of old branding, referenced by no code —
  GitHub's archive and the `.zip` command provide source downloads) and
  `WISHBOT-rebrand-modified-files.txt` (inventory of that partial rebrand).

## Deliberately retained (renaming would break the bot)

- **npm package names:** `wolfsocket`, `wolfbtns`, `wolfmd`, `wolfcarousel`
  (imports, comments, and the `WOLFBTNS` / `WOLFMD` / `WOLFCAROUSEL`
  disable toggles).
- **External API endpoints:** `apis.xwolf.space`, `pair.xwolf.space`,
  `host.xwolf.space`, `apis.wolf.space`, `videeo.litfoxy.space`,
  `foxy.tech` referer, `wolf-host.xcasper.site` panel URL, the
  `7-w.vercel.app/foxy-*.json` remote lists, and external image URLs.
- **Environment variables already deployed:** `WOLF_API_KEY`,
  `FOXY_AI_API_KEY`, `XWOLF_BOT_KEY`, `FOXY_LOADER`. New WISHBOT names
  (`WISHBOT_API_KEY`, `WISHBOT_AI_API_KEY`, `WISHBOT_BOT_KEY`,
  `WISHBOT_LOADER`) are read first; the old names still work.
- **Legacy session prefixes** in `lib/sessionId.js` and its tests, so
  existing session IDs keep working. The canonical prefix is unchanged.
- **Stored data keys:** the `wolfai_config` DB key, the `wolfName` config
  field, `wolf_conv_` conversation keys, the Fly volume name `foxy_data`,
  legacy custom menu-image filenames, and the deploy page's legacy
  localStorage key (read as fallback).
- **Update/loader compatibility:** the `x-foxy-sha256` response header
  (now also accepting `x-wishbot-sha256`) and `.foxy` loader-directory
  detection (now also `.wishbot`).
- **Legacy-name sanitiser patterns** in the AI reply cleaners, which strip
  old branding out of model output, and the `getcmd` private-pattern
  blocklist.
- The bundled download API key value and the egg author address
  `admin@xwolf.space` (external identities, not bot branding).
- "Werewolf" (the game), silent mode / `settings.silent` (feature
  semantics), and all Othuoma branding (owner/pairing identity and the
  canonical session prefix) were left as they were.

## Validation

- `node --check` over all 925 JS/CJS/MJS files: clean (one duplicate
  identifier created by the rename in `lib/ytDownloader.js` was found and
  fixed).
- `npm test`: all 7 session parser tests pass.
- All JSON files parse.
- Relative-import scan: only pre-existing missing imports remain
  (`./tiktok.js` in four imagegen commands, `./commands/add.js` in
  `commands/group/add.js`), unchanged from before the rebrand.
- Full-text search for the old brand names: remaining matches are only the
  retained compatibility tokens listed above.
- The bot was not launched and WhatsApp was not connected; the full
  dependency tree was not installed.

## Custom WISHBOT picture + owner number (2026-12-20, second pass)

- Custom WISHBOT banner artwork (emerald/gold robot mascot,
  "WISHBOT / Smart WhatsApp Bot") is embedded as base64 JPEG in
  `lib/wishbotImage.js` (1000x1000 main, 320x320 thumbnail) so it lives
  in git as text and needs no external image host or sharp.
  `lib/menuMedia.js` `getWishbotLogoBuffer()` returns it first; the SVG
  logo remains only as a fallback.
- It is now the default picture everywhere the bot sends a branded or
  default image: main menu, submenus, button menu (fixed its import of
  the non-existent `getMenuMedia` from `lib/menuMedia.js`), menu2,
  carousel cards, repo, about, truth/dare, ping/up/panel ad-reply
  thumbnails, welcome/goodbye fallbacks, index.js welcome fallback
  (was a Pixabay blank-profile image), getgpp no-group-pic fallback
  (was a catbox image), restore-menu-image and getsettings defaults.
  User-set custom menu images still take priority.
- Removed branded external picture URLs: i.ibb.co wolf-jpg (truth/dare),
  i.ibb.co app.json logo (now the repo's wishbot.svg raw URL — Heroku
  needs a URL, it cannot use the embedded buffer), catbox fallback,
  Pixabay blank profile, GitHub avatar thumbnails.
- Content images are unchanged: YouTube/news thumbnails, generated
  images, and real user/group profile pictures when they exist.
- Owner/developer numbers: all hardcoded owner/dev numbers
  (254703397679, 254713046497, 254733961184, 254785471416,
  254788710904) replaced with 254136114450, including dev fallback
  lists (deduplicated), owner contact default, and the app.json
  OWNER_NUMBER deploy default. Generic example numbers in usage text
  (254712345678, 254703123456, 254798765432) were left as examples.
  OWNER_NUMBER env override behaviour is unchanged. Note: reactdev
  also merges a remote dev list (7-w.vercel.app/foxy-dev.json); the
  owner number is now always kept in that list, but the remote list
  itself is external and may still add other numbers.
- Also fixed the four imagegen caption imports
  (`./tiktok.js` -> `../downloaders/tiktok.js`) so custom captions work.
