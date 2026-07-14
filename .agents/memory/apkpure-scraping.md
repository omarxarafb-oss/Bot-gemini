---
name: APKPure scraping needs cloudscraper
description: Which HTTP client actually gets through APKPure's Cloudflare bot-check, for any future work scraping apkpure.com.
---

APKPure's Cloudflare check appears to fingerprint the TLS/HTTP client, not just headers/UA:

- **Blocked (403 "Just a moment"):** Node's built-in `fetch` (undici), Python `curl_cffi` (even with `impersonate="chrome124"` or no impersonation), Python plain `requests`.
- **Passes:** Python `cloudscraper` (`cloudscraper.create_scraper()`), and plain system `curl` (OpenSSL-based, no impersonation).

**Why:** Cloudflare's check seems to allow simple/generic TLS fingerprints (system curl, cloudscraper's solved-challenge session) but block clients that look like an unsolved browser fingerprint (curl_cffi's Chrome impersonation) — the opposite of the usual "impersonate a browser" bypass strategy.

**How to apply:** For any APKPure automation, use `cloudscraper` from Python (or shell out to system `curl`) rather than Node's fetch/axios or curl_cffi. Useful endpoints:
- Search: `GET https://apkpure.com/search?q=<query>` with `User-Agent: ApkPure/3.19.29 (Android)`.
- Direct download (resolves via redirect to a non-Cloudflare CDN, `data.winudf.com`): `GET https://d.apkpure.com/b/{APK|XAPK}/{packageName}?version=latest`. Some apps only ship XAPK even when APK is requested — check the resolved filename, not the requested type.

Implementation lives in `lib/apkpure_client.py` (Python/cloudscraper) called via `child_process.execFile` from `lib/apkpure.js`.
