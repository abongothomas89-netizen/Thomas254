# WISHBOT

![WISHBOT](https://files.catbox.moe/uffies.jpeg)

WISHBOT is a WhatsApp bot project. This repository package is currently version **7.1.1**.

## Important security and source limitation

The checked-in `index.js` is a bootstrap loader, not the bot's complete source. It downloads an external archive and dynamically executes its contents. The downloaded payload is not included in this repository, so its integrity, behavior, command set, pairing flow, and handling of WhatsApp credentials cannot be independently verified from this source tree.

**Do not deploy this loader with a real WhatsApp session or production API keys until the remote payload has been obtained from its maintainer, reviewed, and verified.** The Heroku configuration below fixes process-type and runtime mismatches; it does not make the external payload trustworthy or prove that the bot will start.

## Heroku deployment configuration

This app is configured as a **worker dyno**, not a web dyno. A WhatsApp client is a long-running background process and should not be configured as a web process unless the application actually starts an HTTP server and binds to Heroku's `PORT`.

- Node.js runtime: 22.x
- Process type: `worker`
- Start command: `npm start`
- Required config var: `SESSION_ID`
- Optional config var: `DATABASE_URL` and provider-specific keys listed in `app.json`

### Deploy

1. Review and verify the complete bot payload before using a real account.
2. Create a Heroku app and connect this GitHub repository, selecting the reviewed deployment branch.
3. In **Heroku Dashboard → Settings → Config Vars**, set `SESSION_ID` privately. Add `DATABASE_URL` only if you have configured PostgreSQL and the application supports it. Add payment or panel credentials only when those features are intentionally enabled.
4. Deploy the selected branch.
5. In **Heroku → Resources**, ensure one `worker` dyno is running. Do not scale a `web` dyno for this bot.
6. Review **Heroku → More → View logs** before connecting a primary WhatsApp account.

For Heroku CLI deployments, after creating the Heroku app and adding its Git remote, deploy the reviewed branch with:

```sh
git push heroku heroku-deploy-hardening:main
heroku ps:scale worker=1
heroku logs --tail
```

Never put session IDs, API keys, database URLs, or webhook secrets in Git, source files, issue comments, or screenshots. Use Heroku Config Vars.

## Pairing

The project documentation previously referenced this pairing page:

[Open the WISHBOT pairing page](https://othuoma123.pairsite.space)

The expected session ID prefix is documented as `OthuomaBOT :~ey`. The pairing implementation is in the external payload and has not been verified. Treat the pairing page as untrusted until independently checked.

## Community

- [Join the WhatsApp group](https://chat.whatsapp.com/JUBpCKJhYXL4A1dHBxlnzr?s=cl&p=a&iam=2)
- [Follow the Othuoma Bot Soteck WhatsApp channel](https://whatsapp.com/channel/0029Vb9dWxU2ZjCuXrboQn0Y)

Joining the group and following the channel require the user to open the links and choose **Join** or **Follow**.

## Project status

The Heroku process configuration has been aligned to a Node 22 worker dyno. This repository still does not contain the bot's actual implementation. The `.wall` and `.song` commands, pairing, reconnection, storage, and message handling cannot be verified until the external payload is supplied and reviewed.

## Maintainer

GitHub owner/author: [thomas250](https://github.com/thomas250)
