// Real WhatsApp interactive buttons/lists via Baileys' "native flow" message
// type. WhatsApp removed the old buttonsMessage/listMessage render path on
// current clients, but interactiveMessage + nativeFlowMessage (the format
// WhatsApp's own official client/business API now uses for buttons and
// lists) still renders. @whiskeysockets/baileys' high-level sendMessage()
// helper doesn't wrap this format, so we build the proto message ourselves
// with generateWAMessageFromContent + relayMessage.

const { generateWAMessageFromContent, proto } = require("@whiskeysockets/baileys");

async function sendInteractive(sock, jid, { text, footer, buttons }) {
  const message = generateWAMessageFromContent(
    jid,
    {
      viewOnceMessage: {
        message: {
          messageContextInfo: {
            deviceListMetadataVersion: 2,
            deviceListMetadata: {},
          },
          interactiveMessage: proto.Message.InteractiveMessage.create({
            body: proto.Message.InteractiveMessage.Body.create({ text }),
            footer: footer
              ? proto.Message.InteractiveMessage.Footer.create({ text: footer })
              : undefined,
            nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({
              buttons,
            }),
          }),
        },
      },
    },
    {}
  );

  await sock.relayMessage(jid, message.message, { messageId: message.key.id });
}

/**
 * A tap-to-pick list (WhatsApp's "single_select" native flow button).
 * @param rows Array of { id, title, description? }
 */
async function sendList(sock, jid, { text, footer, buttonText, rows }) {
  await sendInteractive(sock, jid, {
    text,
    footer,
    buttons: [
      {
        name: "single_select",
        buttonParamsJson: JSON.stringify({
          title: buttonText || "Choose",
          sections: [{ rows }],
        }),
      },
    ],
  });
}

/**
 * A row of quick-reply buttons (WhatsApp's "quick_reply" native flow button).
 * @param choices Array of { id, text }
 */
async function sendQuickReplies(sock, jid, { text, footer, choices }) {
  await sendInteractive(sock, jid, {
    text,
    footer,
    buttons: choices.map((choice) => ({
      name: "quick_reply",
      buttonParamsJson: JSON.stringify({ display_text: choice.text, id: choice.id }),
    })),
  });
}

/**
 * Extract the selected button/row id from an incoming message, if it is a
 * native-flow button reply. Returns null for normal text messages.
 */
function getButtonReplyId(message) {
  const paramsJson = message?.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson;
  if (!paramsJson) return null;
  try {
    const parsed = JSON.parse(paramsJson);
    return parsed.id ?? null;
  } catch (_) {
    return null;
  }
}

module.exports = { sendList, sendQuickReplies, getButtonReplyId };
