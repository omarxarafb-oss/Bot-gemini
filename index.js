const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  Browsers,
} = require("@whiskeysockets/baileys");
const { Boom } = require("@hapi/boom");
const pino = require("pino");
const readline = require("readline");
const config = require("./config");

// Silent logger: Baileys stays quiet, we control what gets printed.
const logger = pino({ level: "silent" });

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const question = (text) => new Promise((resolve) => rl.question(text, resolve));

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState(config.sessionFolder);

  const sock = makeWASocket({
    auth: state,
    logger,
    printQRInTerminal: false,
    browser: Browsers.ubuntu("Chrome"),
  });

  // Request a pairing code instead of scanning a QR code.
  if (!sock.authState.creds.registered) {
    let phoneNumber = config.phoneNumber;
    if (!phoneNumber) {
      phoneNumber = await question("Enter your phone number (with country code, no +): ");
    }
    phoneNumber = phoneNumber.replace(/[^0-9]/g, "");

    setTimeout(async () => {
      try {
        const code = await sock.requestPairingCode(phoneNumber);
        console.log(`\nYour WhatsApp pairing code: ${code}\n`);
        console.log("Open WhatsApp > Linked Devices > Link a Device > Link with phone number instead, then enter this code.\n");
      } catch (err) {
        console.log("Failed to get pairing code:", err.message || err);
      }
    }, 3000);
  }

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", (update) => {
    const { connection, lastDisconnect } = update;

    if (connection === "open") {
      console.log("Connected to WhatsApp successfully.");
    }

    if (connection === "close") {
      const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut;

      console.log("Connection closed.", shouldReconnect ? "Reconnecting..." : "Logged out.");

      if (shouldReconnect) {
        startBot();
      } else {
        rl.close();
      }
    }
  });

  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;

    const msg = messages[0];
    if (!msg.message || msg.key.fromMe) return;

    const from = msg.key.remoteJid;
    const text =
      msg.message.conversation ||
      msg.message.extendedTextMessage?.text ||
      "";

    if (!text) return;

    console.log(`Message from ${from}: ${text}`);

    if (text.trim().toLowerCase() === "!ping") {
      await sock.sendMessage(from, { text: "pong" });
    }
  });
}

startBot();
