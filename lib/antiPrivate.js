const { loadJson, saveJson } = require("./store");

const FILE = "private-warnings.json";
let warnings = loadJson(FILE, {});

function persist() {
  saveJson(FILE, warnings);
}

function addWarning(userId) {
  warnings[userId] = (warnings[userId] || 0) + 1;
  persist();
  return warnings[userId];
}

function getWarnings(userId) {
  return warnings[userId] || 0;
}

module.exports = { addWarning, getWarnings };
