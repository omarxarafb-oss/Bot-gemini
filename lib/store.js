const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "..", "data");
fs.mkdirSync(DATA_DIR, { recursive: true });

function loadJson(name, fallback) {
  const filePath = path.join(DATA_DIR, name);
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (_) {
    return fallback;
  }
}

function saveJson(name, data) {
  const filePath = path.join(DATA_DIR, name);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

module.exports = { loadJson, saveJson };
