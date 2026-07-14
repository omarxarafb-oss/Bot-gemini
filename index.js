const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  Browsers,
} = require("@whiskeysockets/baileys");
const { Boom } = require("@hapi/boom");
const pino = require("pino");
const readline = require("readline");
const fs = require("fs");
const path = require("path");
const config = require("./config");
const { searchApk, getDownloadFile, downloadFile } = require("./lib/apkpure");

const DOWNLOAD_DIR = path.join(__dirname, "downloads");
fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });

function formatBytes(bytes) {
  if (!bytes) return "unknown size";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex++;
  }
  return `${value.toFixed(1)} ${units[unitIndex]}`;
}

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

    const query = text.trim();
    if (!query) return;

    if (query.toLowerCase() === "!ping") {
      await sock.sendMessage(from, { text: "pong" });
      return;
    }

    // No command needed: any other message is treated as an app search query.
    await handleApkRequest(sock, from, query);
  });
}

async function handleApkRequest(sock, from, query) {
  try {
    await sock.sendMessage(from, { text: `🔍 Searching APKPure for "${query}"...` });

    const results = await searchApk(query, 1);
    if (results.length === 0) {
      await sock.sendMessage(from, { text: `No results found for "${query}".` });
      return;
    }

    const app = results[0];
    const file = await getDownloadFile(app.packageName);

    await sock.sendMessage(from, {
      text:
        `📦 *${app.title}*\n` +
        `Developer: ${app.developer}\n` +
        `Package: ${app.packageName}\n` +
        `File: ${file.type} (${formatBytes(file.size)})\n\n` +
        `Sending the file now...`,
    });

    if (file.size && file.size > config.maxApkSizeBytes) {
      await sock.sendMessage(from, {
        text:
          `⚠️ This file is ${formatBytes(file.size)}, above the ${formatBytes(config.maxApkSizeBytes)} limit. ` +
          `Here's the direct download link instead:\n${app.pageUrl}`,
      });
      return;
    }

    const safeName = `${Date.now()}_${file.filename.replace(/[^\w.\-]/g, "_")}`;
    const localPath = path.join(DOWNLOAD_DIR, safeName);

    try {
      await downloadFile(file.url, localPath);

      await sock.sendMessage(from, {
        document: fs.readFileSync(localPath),
        fileName: file.filename,
        mimetype:
          file.type === "XAPK"
            ? "application/xapk-package-archive"
            : "application/vnd.android.package-archive",
      });
    } finally {
      fs.rm(localPath, { force: true }, () => {});
    }
  } catch (err) {
    console.log("APK request failed:", err.message || err);
    await sock.sendMessage(from, {
      text: `Something went wrong searching/downloading "${query}". Please try again.`,
    });
  }
}

startBot();
