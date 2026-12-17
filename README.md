# WISHBOT

![WISHBOT](https://files.catbox.moe/uffies.jpeg)

WISHBOT is a WhatsApp bot project. This repository package is currently version **7.1.1**.

## Pairing

Use the pairing page to connect a WhatsApp account:

[Open the WISHBOT pairing page](https://othuoma123.pairsite.space)

The project configuration expects session IDs to begin with `OthuomaBOT :~ey`. The pairing implementation is provided by a separate remote payload, so confirm that it supports this format before using it.

## Community

- [Join the WhatsApp group](https://chat.whatsapp.com/JUBpCKJhYXL4A1dHBxlnzr?s=cl&p=a&iam=2)
- [Follow the Othuoma Bot Soteck WhatsApp channel](https://whatsapp.com/channel/0029Vb9dWxU2ZjCuXrboQn0Y)

Joining the group and following the channel require the user to open the links and choose **Join** or **Follow**.

## Project status

The included `index.js` is a bootstrap loader that retrieves additional code from a remote payload. That payload is not included in this project ZIP, so the bot's command list and welcome-message behavior cannot be verified or edited from this package alone. Inspect the remote code before running the project.

The `.wall` and `.song` commands have not been verified as implemented.

## Maintainer

GitHub owner/author: [thomas250](https://github.com/thomas250)
