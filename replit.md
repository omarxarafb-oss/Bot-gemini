# WhatsApp Bot (Baileys)

## Overview
A simple WhatsApp bot built with the Baileys library (`@whiskeysockets/baileys`). It connects using a **pairing code** (not a QR code) for the phone number configured in `config.js`, and replies `pong` to any `!ping` message it receives.

## Structure
- `config.js` — bot configuration (phone number for pairing, session folder name, bot name, max APK size).
- `index.js` — bot logic: connects to WhatsApp, requests the pairing code, handles reconnects, and processes incoming messages. Any non-`!ping` message is treated as an app-search query (no command prefix needed).
- `lib/apkpure.js` — Node wrapper that shells out to `lib/apkpure_client.py` for APKPure search/download.
- `lib/apkpure_client.py` — Python helper using `cloudscraper` to search APKPure and resolve/download the direct APK/XAPK file. Required because APKPure's Cloudflare bot-check blocks Node's fetch and Python's `requests`/`curl_cffi`, but passes `cloudscraper` (and plain system `curl`).
- `downloads/` — scratch folder for in-progress APK/XAPK downloads; each file is deleted right after being sent.
- `session/` — auto-created folder that stores WhatsApp auth credentials after pairing (do not delete once linked, or you'll need to re-pair).

## APK search & download
Send the bot any app name (e.g. "whatsapp") in chat — no command needed. It searches APKPure, replies with app info (name, developer, package, file size), then downloads and sends the APK (or XAPK for split-apk-only apps) as a WhatsApp document. Files above `config.maxApkSizeBytes` (default 500MB) are skipped in favor of a direct link, to keep transfers fast and memory use reasonable.

## Running
The "WhatsApp Bot" workflow runs `node index.js` automatically. On first run (no `session/` folder yet), it prints a pairing code to the console:

```
Your WhatsApp pairing code: XXXXXXXX
```

To link the bot's WhatsApp account:
1. Open WhatsApp on the phone number set in `config.js` (currently `212674417113`).
2. Go to **Settings > Linked Devices > Link a Device > Link with phone number instead**.
3. Enter the pairing code shown in the workflow console.

Once paired, credentials are saved to `session/` and the bot reconnects automatically on restarts without needing a new pairing code.

## Notes
- Logging is silenced (`pino({ level: "silent" })`) so only pairing/connection status and incoming messages are printed to the console — kept clean on purpose.
- To change the pairing phone number, edit `phoneNumber` in `config.js` and delete the `session/` folder to force a fresh pairing.
