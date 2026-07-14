const { execFile } = require("child_process");
const path = require("path");

const PY_SCRIPT = path.join(__dirname, "apkpure_client.py");
const MAX_BUFFER = 10 * 1024 * 1024; // enough for search-result HTML/JSON

function runPython(args, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    execFile(
      "python3",
      [PY_SCRIPT, ...args],
      { maxBuffer: MAX_BUFFER, timeout: timeoutMs },
      (err, stdout, stderr) => {
        if (err) {
          // The script prints {"error": "..."} to stdout even on failure.
          try {
            const parsed = JSON.parse(stdout);
            if (parsed.error) return reject(new Error(parsed.error));
          } catch (_) {
            // fall through
          }
          return reject(new Error(stderr || err.message));
        }
        try {
          resolve(JSON.parse(stdout));
        } catch (parseErr) {
          reject(new Error(`Unexpected output from apkpure_client.py: ${stdout}`));
        }
      }
    );
  });
}

/**
 * Search APKPure for apps matching a query.
 * @returns {Promise<Array<{title, packageName, developer, icon, pageUrl}>>}
 */
function searchApk(query, limit = 5) {
  return runPython(["search", query, String(limit)]);
}

/**
 * Resolve the direct download file for a package (APK, falling back to XAPK
 * for split-apk-only apps).
 * @returns {Promise<{url, resolvedUrl, type, filename, size}>}
 */
function getDownloadFile(packageName) {
  return runPython(["fileinfo", packageName]);
}

/**
 * Download a file to a local path. Uses no timeout since APK/XAPK downloads
 * can be large and slow.
 * @returns {Promise<{path, size}>}
 */
function downloadFile(url, destPath) {
  return runPython(["download", url, destPath], 0);
}

module.exports = { searchApk, getDownloadFile, downloadFile };
