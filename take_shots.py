#!/usr/bin/env python3
"""Take Ember Cup's staged screenshots with Playwright + the cached Chromium.

Serves game/ via `node serve.ts --port <port>`, loads each scene from
shots.json, waits for window.__shotReady, collects page errors (must be
zero), and saves 1280x720 JPEGs into screenshots/.

Usage: python3 take_shots.py [--port 8123]
"""
import json
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SHOTS = json.loads((ROOT / "shots.json").read_text())
CHROME = "/home/hatch/.cache/ms-playwright/chromium-1193/chrome-linux/chrome"


def main() -> int:
    port = 8123
    if "--port" in sys.argv:
        port = int(sys.argv[sys.argv.index("--port") + 1])
    from playwright.sync_api import sync_playwright

    server = subprocess.Popen(
        ["node", "serve.ts", "--port", str(port)],
        cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
    )
    try:
        base = f"http://127.0.0.1:{port}"
        for _ in range(50):
            try:
                urllib.request.urlopen(base + "/index.html", timeout=1)
                break
            except Exception:
                time.sleep(0.2)
        errors = []
        failed_requests = []
        with sync_playwright() as pw:
            browser = pw.chromium.launch(
                executable_path=CHROME, args=["--no-sandbox"])
            page = browser.new_page(viewport={"width": 1280, "height": 720})
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "favicon" not in m.text else None)
            page.on("requestfailed", lambda r: failed_requests.append(r.url))
            for shot in SHOTS:
                page.goto(base + "/" + shot["query"], wait_until="load")
                page.wait_for_function("window.__shotReady === true", timeout=15000)
                page.wait_for_timeout(150)
                out = ROOT / "screenshots" / shot["name"]
                page.screenshot(path=str(out), type="jpeg", quality=88)
                print(f"{shot['name']}: {out.stat().st_size} bytes")
            browser.close()
        print(f"page errors: {len(errors)} {errors}")
        print(f"failed requests: {len(failed_requests)} {failed_requests}")
        if errors or failed_requests:
            return 1
        return 0
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except subprocess.TimeoutExpired:
            server.kill()


if __name__ == "__main__":
    sys.exit(main())
