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
In a private chat, send any app name (e.g. "whatsapp") — no command needed. In a group, use `!apk <name>`. The bot searches APKPure and replies with up to 10 numbered results (title + developer); reply with a number to download. It sends whatever file type (APK or XAPK) APKPure's own page actually offers for that app — never guesses. Files above `config.maxApkSizeBytes` (default 500MB) are skipped in favor of a direct link.

## Group moderation
Group admins can toggle with `!antilink on/off` and `!antibadwords on/off` (per group, persisted in `data/group-settings.json`). Violations get a warning reply; after `config.groupModeration.warnThreshold` warnings the member is removed — but only if the bot itself is a group admin (required for both deleting messages and removing members). Admins and numbers in `config.ownerNumbers` are exempt.

## Anti-private
`config.antiPrivate.mode` controls DM behavior: `"off"` (default) replies normally, `"warn"` sends a warning instead of processing the message, `"block"` warns then blocks the sender after `warnThreshold` DMs. Numbers in `config.ownerNumbers` always bypass this.

## Games
Send `!games` (private or group) for a tappable menu (Guess the Number, Rock-Paper-Scissors), then follow the prompts.

## Interactive buttons
`lib/interactiveButtons.js` sends real tappable WhatsApp buttons/lists using Baileys' "native flow" message format (`interactiveMessage` + `nativeFlowMessage`), which is what current WhatsApp clients actually render — the older `buttonsMessage`/`listMessage` types are deprecated and silently fail on modern clients. Used for the APK results list and the games/RPS choices. Every button send has a plain-numbered-text fallback (still works by typing the number) in case a client doesn't render buttons.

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
