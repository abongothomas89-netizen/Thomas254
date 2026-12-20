# WISHBOT Pairing Site 🤖⭐

Standalone pairing site for the WISHBOT WhatsApp bot. Users pair with a
**pairing code** or **QR code**, and their `SESSION_ID` is dropped straight
to **the number that paired** on WhatsApp — so when the owner pairs
**+254136114450**, it lands on the owner's number. It is also shown once on
the site to the person who paired, as a backup if the WhatsApp message fails.

> 🔐 **Security:** a SESSION_ID is sent **only to the paired number**, never
> to the owner or any third party. Anyone holding a SESSION_ID can take over
> that WhatsApp session, so treat it like a password: never share it, never
> commit it to GitHub, and only set it as a deployment secret/env var.

## Run locally

```sh
cd pairing-site
npm install
npm start          # http://localhost:3000
```

The page/API layer is zero-dependency (`node:http`); `wolfsocket`, `pino`
and `qrcode` are only loaded when a pairing attempt actually starts.

## Deploy

Deploy this folder as its own app (separate from the bot):

| Host | Settings |
| --- | --- |
| **SadeNet** | New app from this repo, root/working directory `pairing-site`, start command `npm start`, install command `npm install` |
| **Heroku** | App with buildpack Node.js; set the app's root to `pairing-site` (or deploy this folder alone) |
| **Railway / Render** | Root directory `pairing-site`, build `npm install`, start `npm start` |

Environment variables:

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `PORT` | no | `3000` | Port to listen on (most hosts set this for you) |
| `OWNER_NUMBER` | no | `254136114450` | Owner number shown on the site / in the session message |
| `SITE_NAME` | no | `WISHBOT` | Site name in title and logs |

After deploying, point users to the site URL, and update the pairing link in
the main repo README to your deployed URL.

## Deploy the bot to Heroku

The pairing page includes a **Deploy to Heroku** button (also shown right
after a successful pairing). It deploys the bot repo itself, so Heroku uses
the bot's root `app.json`:

[![Deploy to Heroku](https://www.herokucdn.com/deploy/button.svg)](https://www.heroku.com/deploy?template=https://github.com/abongothomas89-netizen/Thomas254)

When Heroku asks, paste the whole `OthuomaBOT:-…` value from pairing into
`SESSION_ID` (no quotes, no spaces). `OWNER_NUMBER` already defaults to
`254136114450` in `app.json`.

## How it works

1. User enters their full WhatsApp number (country code, digits only) or
   chooses QR mode.
2. Server starts a temporary WhatsApp socket (`wolfsocket`, same flow as the
   bot's `.pair` command: pairing code is requested when WhatsApp sends the
   QR challenge; 515 restart-required is handled by reconnecting).
3. Attempts expire after ~3 minutes; one active attempt per number, basic
   per-IP/per-number rate limiting, temp auth data is deleted afterwards.
4. On connect, `creds.json` is encoded exactly as the bot expects —
   `OthuomaBOT:-` + Base64(JSON creds), verified against
   `lib/sessionId.js` `parseSessionId` — and sent via WhatsApp to the paired
   number with setup instructions. The socket is ended **without logout**,
   so the linked device (and the SESSION_ID) stays valid for the bot.

## Endpoints

| Route | Purpose |
| --- | --- |
| `GET /` | Pairing page |
| `GET /banner.jpg` | WISHBOT banner (embedded, no external host) |
| `GET /favicon.svg`, `GET /favicon.ico` | Favicon |
| `GET /api/config` | `{ siteName, ownerNumber }` |
| `POST /api/pair` `{ phone }` | Start pairing-code attempt → `{ id, code, status, expiresAt }` |
| `POST /api/qr` | Start QR attempt → `{ id, qr, status, expiresAt }` |
| `GET /api/status/:id` | Poll: `pending \| code \| qr \| connected \| done \| expired \| error`; `sessionId` is included once, only on the first `done` response |

## Using the SESSION_ID

Set it on the bot host as an environment variable, whole value, no quotes,
no spaces, then restart/redeploy:

```text
SESSION_ID=OthuomaBOT:-eyJ...the-rest-of-your-session...
OWNER_NUMBER=254136114450
```

## Tests

```sh
npm test   # session encode/parse round-trip, phone validation, code format
```
