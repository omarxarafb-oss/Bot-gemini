module.exports = {
  // Phone number used to request the WhatsApp pairing code.
  // Format: country code + number, digits only (no +, spaces or dashes).
  phoneNumber: "212674417113",

  // Folder where the WhatsApp session credentials are stored.
  sessionFolder: "session",

  // Bot display name shown in some WhatsApp client contexts.
  botName: "MyWhatsAppBot",

  // Max APK/XAPK file size (bytes) the bot will attempt to send.
  // WhatsApp documents top out around 2GB, but large transfers are slow
  // and memory-heavy, so we cap well below that by default.
  maxApkSizeBytes: 500 * 1024 * 1024, // 500 MB
};
