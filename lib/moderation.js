const config = require("../config");

const LINK_REGEX = /(https?:\/\/|www\.)\S+/i;

function containsLink(text) {
  return LINK_REGEX.test(text || "");
}

function containsBadWord(text) {
  if (!text) return false;
  const lower = text.toLowerCase();
  return config.groupModeration.badWords.some((word) =>
    lower.includes(word.toLowerCase())
  );
}

module.exports = { containsLink, containsBadWord };
