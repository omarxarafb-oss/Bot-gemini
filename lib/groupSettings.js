const { loadJson, saveJson } = require("./store");
const config = require("../config");

const SETTINGS_FILE = "group-settings.json";
const WARNINGS_FILE = "group-warnings.json";

let settings = loadJson(SETTINGS_FILE, {});
let warnings = loadJson(WARNINGS_FILE, {});

function persistSettings() {
  saveJson(SETTINGS_FILE, settings);
}

function persistWarnings() {
  saveJson(WARNINGS_FILE, warnings);
}

function getGroupSettings(jid) {
  if (!settings[jid]) {
    settings[jid] = {
      antiLink: config.groupModeration.defaultAntiLink,
      antiBadWords: config.groupModeration.defaultAntiBadWords,
    };
    persistSettings();
  }
  return settings[jid];
}

function setGroupSetting(jid, key, value) {
  const current = getGroupSettings(jid);
  current[key] = value;
  persistSettings();
}

function addWarning(jid, userId) {
  warnings[jid] = warnings[jid] || {};
  warnings[jid][userId] = (warnings[jid][userId] || 0) + 1;
  persistWarnings();
  return warnings[jid][userId];
}

function resetWarnings(jid, userId) {
  if (warnings[jid] && warnings[jid][userId] !== undefined) {
    delete warnings[jid][userId];
    persistWarnings();
  }
}

function getWarnings(jid, userId) {
  return (warnings[jid] && warnings[jid][userId]) || 0;
}

module.exports = {
  getGroupSettings,
  setGroupSetting,
  addWarning,
  resetWarnings,
  getWarnings,
};
