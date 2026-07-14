---
name: WhatsApp interactive buttons via Baileys native flow
description: How to send real tappable buttons/lists in a Baileys WhatsApp bot when the high-level sendMessage() buttons param doesn't render.
---

WhatsApp deprecated the old `buttonsMessage`/`listMessage` proto types — many current clients silently fail to render them. `@whiskeysockets/baileys`'s high-level `sock.sendMessage(jid, { buttons: [...] })` wraps that old format, so it does not need "a different library" to fix — the real fix is a different message *format*, still supported by the same library.

**Why:** WhatsApp's own current clients render `interactiveMessage` + `nativeFlowMessage` (`quick_reply` for simple buttons, `single_select` for lists) instead. Baileys' WAProto already includes these types; there's just no convenience wrapper, so you build the proto directly with `generateWAMessageFromContent` + `sock.relayMessage(jid, message.message, { messageId: message.key.id })`, wrapped in a `viewOnceMessage` envelope (required for it to render). Incoming button taps arrive as `message.interactiveResponseMessage.nativeFlowResponseMessage.paramsJson`, a JSON string like `{"id": "..."}`.

**How to apply:** Before recommending a library swap for "buttons don't work" in a Baileys bot, check whether the bot is using the deprecated `buttonsMessage`/`listMessage` helper vs. native flow. Implementation lives in `lib/interactiveButtons.js` in this project (`sendList`, `sendQuickReplies`, `getButtonReplyId`) — always pair with a plain-text fallback since native-flow rendering can still vary by client version.
