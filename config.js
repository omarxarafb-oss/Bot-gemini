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

  // Numbers (digits only, with country code) that can use owner-only
  // features (like DMing the bot freely when antiPrivate is on).
  ownerNumbers: ["212674417113"],

  groupModeration: {
    // Defaults applied the first time a group is seen; admins can toggle
    // per group afterwards with !antilink / !antibadwords.
    defaultAntiLink: false,
    defaultAntiBadWords: false,
    // Warnings before a repeat offender is removed from the group.
    warnThreshold: 3,
    badWords: [
      "fuck", "shit", "bitch", "asshole", "bastard", "dick", "pussy",
      "cunt", "slut", "whore", "nigger", "faggot",
    ],
  },

  antiPrivate: {
    // "off": DMs work normally.
    // "warn": non-owners get a warning message instead of a real reply.
    // "block": non-owners get warned, then blocked after warnThreshold DMs.
    mode: "off",
    warnThreshold: 3,
    message: "This bot only replies inside groups. Please use it from a group instead.",
  },
};
