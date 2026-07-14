#!/usr/bin/env python3
"""
APKPure client used as a subprocess helper from index.js.

APKPure sits behind a Cloudflare bot check that blocks plain HTTP clients
(Node fetch/undici, curl_cffi's Chrome-TLS impersonation, raw requests) but
allows cloudscraper, which solves the Cloudflare JS challenge itself.

Usage:
  python3 apkpure_client.py search <query> [limit]
  python3 apkpure_client.py fileinfo <packageName>
  python3 apkpure_client.py download <url> <destPath>

Each command prints a single JSON object/array to stdout and exits 0 on
success, or prints {"error": "..."} and exits 1 on failure.
"""
import json
import re
import sys
from urllib.parse import unquote

import cloudscraper

UA = "ApkPure/3.19.29 (Android)"

ENTRY_RE = re.compile(
    r'href="https://apkpure\.com/([a-z0-9-]+)/([\w.]+)"[^>]*>\s*'
    r'.*?<img[^>]*src="([^"]*)"[^>]*/?>\s*'
    r'.*?<p class="p1">\s*([^<]*?)\s*</p>\s*'
    r'.*?<p class="p2">([^<]*)</p>',
    re.S,
)


def get_session():
    session = cloudscraper.create_scraper()
    session.headers.update({"User-Agent": UA})
    return session


def fail(message):
    print(json.dumps({"error": str(message)}))
    sys.exit(1)


def cmd_search(query, limit=5):
    session = get_session()
    resp = session.get(
        "https://apkpure.com/search", params={"q": query}, timeout=20
    )
    if resp.status_code != 200:
        fail(f"search HTTP {resp.status_code}")

    results = []
    seen = set()
    for match in ENTRY_RE.finditer(resp.text):
        slug, package_name, icon, title, developer = match.groups()
        if package_name in seen:
            continue
        seen.add(package_name)
        results.append(
            {
                "title": title.strip(),
                "packageName": package_name,
                "developer": developer.strip(),
                "icon": icon,
                "pageUrl": f"https://apkpure.com/{slug}/{package_name}",
            }
        )
        if len(results) >= limit:
            break

    print(json.dumps(results))


DOWNLOAD_BTN_RE = re.compile(
    r'<a href="(https://d\.apkpure\.com/b/[^"]+)"[^>]*class="[^"]*download-start-btn[^"]*"'
)


def cmd_fileinfo(package_name):
    session = get_session()

    # "x" is a throwaway slug -- APKPure redirects to the real slug for the
    # package regardless, so we don't need to know it up front.
    page_resp = session.get(
        f"https://apkpure.com/x/{package_name}/download", timeout=20
    )
    if page_resp.status_code != 200:
        fail(f"download page HTTP {page_resp.status_code}")

    btn_match = DOWNLOAD_BTN_RE.search(page_resp.text)
    if not btn_match:
        fail("could not find a download link on the app's page")

    # Use exactly the link APKPure's own page offers as the primary
    # download -- whatever type (APK or XAPK) that happens to be.
    url = btn_match.group(1)
    resp = session.head(url, allow_redirects=True, timeout=20)
    if resp.status_code != 200:
        fail(f"download HTTP {resp.status_code}")

    disposition = resp.headers.get("content-disposition", "")
    name_match = re.search(r'filename="([^"]+)"', disposition)
    size = int(resp.headers.get("content-length", "0") or "0")
    filename = (
        unquote(name_match.group(1))
        if name_match
        else f"{package_name}.apk"
    )
    file_type = "XAPK" if filename.lower().endswith(".xapk") else "APK"

    print(
        json.dumps(
            {
                "url": url,
                "resolvedUrl": resp.url,
                "type": file_type,
                "filename": filename,
                "size": size,
            }
        )
    )


def cmd_download(url, dest_path):
    session = get_session()
    try:
        with session.get(url, allow_redirects=True, timeout=None, stream=True) as resp:
            if resp.status_code != 200:
                fail(f"download HTTP {resp.status_code}")
            total = 0
            with open(dest_path, "wb") as fh:
                for chunk in resp.iter_content(chunk_size=1024 * 256):
                    if chunk:
                        fh.write(chunk)
                        total += len(chunk)
        print(json.dumps({"path": dest_path, "size": total}))
    except Exception as exc:  # noqa: BLE001
        fail(exc)


def main():
    if len(sys.argv) < 2:
        fail("missing command")

    command = sys.argv[1]
    try:
        if command == "search":
            query = sys.argv[2]
            limit = int(sys.argv[3]) if len(sys.argv) > 3 else 5
            cmd_search(query, limit)
        elif command == "fileinfo":
            cmd_fileinfo(sys.argv[2])
        elif command == "download":
            cmd_download(sys.argv[2], sys.argv[3])
        else:
            fail(f"unknown command: {command}")
    except IndexError:
        fail("missing arguments")


if __name__ == "__main__":
    main()
