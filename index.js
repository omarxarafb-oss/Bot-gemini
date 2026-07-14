const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  Browsers,
  jidNormalizedUser,
  isJidGroup,
} = require("@whiskeysockets/baileys");
const { Boom } = require("@hapi/boom");
const pino = require("pino");
const readline = require("readline");
const fs = require("fs");
const path = require("path");
const config = require("./config");
const { searchApk, getDownloadFile, downloadFile } = require("./lib/apkpure");
const moderation = require("./lib/moderation");
const groupSettings = require("./lib/groupSettings");
const antiPrivate = require("./lib/antiPrivate");
const pendingActions = require("./lib/pendingActions");
const games = require("./lib/games");
const buttons = require("./lib/interactiveButtons");

const DOWNLOAD_DIR = path.join(__dirname, "downloads");
fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });

const SEARCH_RESULT_LIMIT = 10;
const groupMetaCache = new Map();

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

function numberFromJid(jid) {
  return jidNormalizedUser(jid).split("@")[0];
}

function isOwner(jid) {
  return config.ownerNumbers.includes(numberFromJid(jid));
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

  // ---- group helpers ----

  async function getGroupMetadata(jid) {
    const cached = groupMetaCache.get(jid);
    if (cached && Date.now() - cached.fetchedAt < 5 * 60 * 1000) {
      return cached.metadata;
    }
    const metadata = await sock.groupMetadata(jid);
    groupMetaCache.set(jid, { metadata, fetchedAt: Date.now() });
    return metadata;
  }

  async function isParticipantAdmin(jid, participantJid) {
    try {
      const metadata = await getGroupMetadata(jid);
      const normalized = jidNormalizedUser(participantJid);
      const participant = metadata.participants.find(
        (p) => jidNormalizedUser(p.id) === normalized
      );
      return !!participant && (participant.admin === "admin" || participant.admin === "superadmin");
    } catch (err) {
      console.log("Failed to check group admin status:", err.message || err);
      return false;
    }
  }

  async function isBotAdmin(jid) {
    return isParticipantAdmin(jid, sock.user.id);
  }

  // ---- group moderation ----

  async function handleGroupModeration(jid, senderJid, text, msgKey) {
    if (isOwner(senderJid)) return false;
    if (await isParticipantAdmin(jid, senderJid)) return false;

    const settings = groupSettings.getGroupSettings(jid);
    const violation = settings.antiLink && moderation.containsLink(text)
      ? "link"
      : settings.antiBadWords && moderation.containsBadWord(text)
        ? "bad language"
        : null;

    if (!violation) return false;

    const botCanModerate = await isBotAdmin(jid);
    if (botCanModerate && msgKey) {
      try {
        await sock.sendMessage(jid, { delete: msgKey });
      } catch (err) {
        console.log("Failed to delete message:", err.message || err);
      }
    }

    const count = groupSettings.addWarning(jid, senderJid);
    const threshold = config.groupModeration.warnThreshold;
    const mention = `@${numberFromJid(senderJid)}`;

    if (count >= threshold && botCanModerate) {
      try {
        await sock.groupParticipantsUpdate(jid, [jidNormalizedUser(senderJid)], "remove");
        await sock.sendMessage(jid, {
          text: `🚫 ${mention} was removed for repeated ${violation} (${count}/${threshold} warnings).`,
          mentions: [jidNormalizedUser(senderJid)],
        });
      } catch (err) {
        console.log("Failed to remove participant:", err.message || err);
      }
      groupSettings.resetWarnings(jid, senderJid);
    } else {
      await sock.sendMessage(jid, {
        text: `⚠️ ${mention} please avoid posting ${violation} here. Warning ${count}/${threshold}.`,
        mentions: [jidNormalizedUser(senderJid)],
      });
    }

    return true;
  }

  async function handleModerationCommand(jid, senderJid, lower) {
    const match = lower.match(/^!(antilink|antibadwords)\s+(on|off)$/);
    if (!match) return false;

    if (!isOwner(senderJid) && !(await isParticipantAdmin(jid, senderJid))) {
      await sock.sendMessage(jid, { text: "Only group admins can change this setting." });
      return true;
    }

    const key = match[1] === "antilink" ? "antiLink" : "antiBadWords";
    const value = match[2] === "on";
    groupSettings.setGroupSetting(jid, key, value);

    await sock.sendMessage(jid, {
      text: `${match[1] === "antilink" ? "Anti-link" : "Anti-bad-words"} is now ${value ? "ON" : "OFF"}.`,
    });
    return true;
  }

  // ---- anti-private ----

  async function handleAntiPrivate(from) {
    if (config.antiPrivate.mode === "off") return false;
    if (isOwner(from)) return false;

    const count = antiPrivate.addWarning(from);

    if (config.antiPrivate.mode === "block" && count >= config.antiPrivate.warnThreshold) {
      await sock.sendMessage(from, { text: config.antiPrivate.message });
      try {
        await sock.updateBlockStatus(from, "block");
      } catch (err) {
        console.log("Failed to block user:", err.message || err);
      }
      return true;
    }

    await sock.sendMessage(from, { text: config.antiPrivate.message });
    return true;
  }

  // ---- interactive button helpers (fall back to plain text if the
  // client/network doesn't render native-flow buttons) ----

  async function sendChoiceList(from, { text, footer, buttonText, rows, fallbackText }) {
    try {
      await buttons.sendList(sock, from, { text, footer, buttonText, rows });
    } catch (err) {
      console.log("Interactive list failed, falling back to text:", err.message || err);
      await sock.sendMessage(from, { text: fallbackText });
    }
  }

  async function sendQuickReplies(from, { text, footer, choices, fallbackText }) {
    try {
      await buttons.sendQuickReplies(sock, from, { text, footer, choices });
    } catch (err) {
      console.log("Interactive buttons failed, falling back to text:", err.message || err);
      await sock.sendMessage(from, { text: fallbackText });
    }
  }

  // ---- pending "reply with a number" flows ----

  async function handlePending(from, query) {
    const pending = pendingActions.getPending(from);
    if (!pending) return false;

    if (pending.type === "apkResults") {
      const index = parseInt(query, 10);
      if (Number.isNaN(index) || index < 1 || index > pending.data.results.length) {
        pendingActions.clearPending(from);
        return false; // let normal handling take over (new search, command, etc.)
      }
      const app = pending.data.results[index - 1];
      pendingActions.clearPending(from);
      await proceedWithApkDownload(from, app);
      return true;
    }

    if (pending.type === "gameMenu") {
      const index = parseInt(query, 10);
      const gameDef = games.gameByIndex(index);
      if (!gameDef) {
        pendingActions.clearPending(from);
        return false;
      }
      const started = games.startGame(gameDef.id);
      pendingActions.setPending(from, "game", { id: started.id, state: started.state }, 120000);
      if (started.id === "rps") {
        await sendQuickReplies(from, {
          text: started.message,
          choices: [
            { id: "rock", text: "✊ Rock" },
            { id: "paper", text: "✋ Paper" },
            { id: "scissors", text: "✌️ Scissors" },
          ],
          fallbackText: started.message,
        });
      } else {
        await sock.sendMessage(from, { text: started.message });
      }
      return true;
    }

    if (pending.type === "game") {
      if (pending.data.id === "guess") {
        const result = games.playGuess(pending.data.state, query);
        if (result.done) {
          pendingActions.clearPending(from);
        } else {
          pendingActions.setPending(from, "game", pending.data, 120000);
        }
        await sock.sendMessage(from, { text: result.message });
        return true;
      }
      if (pending.data.id === "rps") {
        const result = games.playRps(query);
        pendingActions.clearPending(from);
        await sock.sendMessage(from, { text: result.message });
        return true;
      }
    }

    return false;
  }

  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;

    const msg = messages[0];
    if (!msg.message || msg.key.fromMe) return;

    const from = msg.key.remoteJid;
    const buttonReplyId = buttons.getButtonReplyId(msg.message);
    const text =
      msg.message.conversation ||
      msg.message.extendedTextMessage?.text ||
      buttonReplyId ||
      "";

    if (!text) return;

    const isGroup = isJidGroup(from);
    const senderJid = isGroup ? msg.key.participant : from;

    console.log(`Message from ${from}: ${text}`);

    const query = text.trim();
    if (!query) return;
    const lower = query.toLowerCase();

    try {
      if (isGroup) {
        if (await handleModerationCommand(from, senderJid, lower)) return;
        if (await handleGroupModeration(from, senderJid, query, msg.key)) return;
      } else {
        if (await handleAntiPrivate(from)) return;
      }

      if (lower === "!ping") {
        await sock.sendMessage(from, { text: "pong" });
        return;
      }

      if (lower === "!games") {
        pendingActions.setPending(from, "gameMenu", {}, 120000);
        await sendQuickReplies(from, {
          text: "🎮 Pick a game:",
          choices: games.GAMES.map((g, i) => ({ id: String(i + 1), text: g.title })),
          fallbackText: games.menuText(),
        });
        return;
      }

      if (await handlePending(from, query)) return;

      if (isGroup) {
        // Groups need an explicit command so normal chat isn't disrupted.
        const match = query.match(/^!apk\s+(.+)$/i);
        if (match) {
          await handleApkSearch(from, match[1].trim());
        }
        return;
      }

      // Private chats: no command needed, any text is an app search query.
      await handleApkSearch(from, query);
    } catch (err) {
      console.log("Message handling failed:", err.message || err);
    }
  });

  async function handleApkSearch(from, query) {
    try {
      await sock.sendMessage(from, { text: `🔍 Searching APKPure for "${query}"...` });

      const results = await searchApk(query, SEARCH_RESULT_LIMIT);
      if (results.length === 0) {
        await sock.sendMessage(from, { text: `No results found for "${query}".` });
        return;
      }

      pendingActions.setPending(from, "apkResults", { results }, 120000);

      await sendChoiceList(from, {
        text: `📱 Found ${results.length} result${results.length > 1 ? "s" : ""} for "${query}". Tap one to download:`,
        buttonText: "View results",
        rows: results.map((app, i) => ({
          id: String(i + 1),
          title: app.title,
          description: app.developer,
        })),
        fallbackText:
          `📱 Found ${results.length} result${results.length > 1 ? "s" : ""} for "${query}":\n\n` +
          results
            .map((app, i) => `${i + 1}. *${app.title}* — ${app.developer}`)
            .join("\n") +
          "\n\nReply with a number to download.",
      });
    } catch (err) {
      console.log("APK search failed:", err.message || err);
      await sock.sendMessage(from, {
        text: `Something went wrong searching for "${query}". Please try again.`,
      });
    }
  }

  async function proceedWithApkDownload(from, app) {
    try {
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
      console.log("APK download failed:", err.message || err);
      await sock.sendMessage(from, {
        text: `Something went wrong downloading "${app.title}". Please try again.`,
      });
    }
  }
}

startBot();
