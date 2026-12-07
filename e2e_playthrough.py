#!/usr/bin/env python3
"""End-to-end playthrough of Ember Cup in a real browser (no staged shots).

- Loads the title screen, starts with Enter.
- Moves with WASD, passes with J, cycles with Tab, shoots with K (held to
  charge) and with a mouse click at the goal.
- Plays a ?quick=1 match (20 s) through to the full-time screen, then
  presses R to restart.
- Fails on any page error or failed network request.

Usage: python3 e2e_playthrough.py [--port 8126]
"""
import json
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CHROME = "/home/hatch/.cache/ms-playwright/chromium-1193/chrome-linux/chrome"


def main() -> int:
    port = 8126
    if "--port" in sys.argv:
        port = int(sys.argv[sys.argv.index("--port") + 1])
    from playwright.sync_api import sync_playwright

    server = subprocess.Popen(
        ["node", "serve.ts", "--port", str(port)],
        cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
    )
    results = {}
    try:
        base = f"http://127.0.0.1:{port}"
        for _ in range(50):
            try:
                urllib.request.urlopen(base + "/index.html", timeout=1)
                break
            except Exception:
                time.sleep(0.2)
        errors, failed = [], []
        with sync_playwright() as pw:
            browser = pw.chromium.launch(
                executable_path=CHROME, args=["--no-sandbox"])
            page = browser.new_page(viewport={"width": 1280, "height": 720})
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            page.on("requestfailed", lambda r: failed.append(r.url))

            page.goto(base + "/?quick=1&seed=11", wait_until="load")
            page.wait_for_timeout(600)
            page.screenshot(path=str(ROOT / "e2e-title.png"))
            results["title_screen"] = True

            # Kick off.
            page.keyboard.press("Enter")
            page.wait_for_timeout(500)

            # Move up the pitch for a couple of seconds.
            page.keyboard.down("d")
            page.keyboard.down("w")
            page.wait_for_timeout(1500)
            page.keyboard.up("w")
            page.wait_for_timeout(800)
            page.keyboard.up("d")

            # Pass, then cycle to another Fox.
            page.keyboard.press("j")
            page.wait_for_timeout(400)
            page.keyboard.press("Tab")
            page.wait_for_timeout(300)
            results["pass_and_tab"] = True

            # Sprint briefly (stamina drains).
            page.keyboard.down("Shift")
            page.keyboard.down("d")
            page.wait_for_timeout(700)
            page.keyboard.up("d")
            page.keyboard.up("Shift")

            # Charged keyboard shot: hold K, release.
            page.keyboard.down("k")
            page.wait_for_timeout(650)
            page.keyboard.up("k")
            page.wait_for_timeout(800)
            results["keyboard_shot"] = True

            # Mouse click shoot at the Rovers' goal.
            page.mouse.click(1150, 360)
            page.wait_for_timeout(800)
            results["mouse_click_shot"] = True

            # Pause and resume.
            page.keyboard.press("p")
            page.wait_for_timeout(300)
            page.keyboard.press("p")
            page.wait_for_timeout(300)
            results["pause_resume"] = True

            # Let the rest of the 20 s match run out (clock started at kickoff).
            page.wait_for_timeout(16000)
            page.wait_for_function(
                "document.querySelector('#status') && true", timeout=5000)
            # Full-time screen shows when the world hits full time; poll the
            # canvas pixels via a probe: the result text is drawn on canvas,
            # so instead watch the scoreboard clock reaching 00:20 through a
            # screenshot and the status line text.
            status = page.evaluate("document.getElementById('status').textContent")
            results["status_at_end"] = status
            page.screenshot(path=str(ROOT / "e2e-fulltime.png"))
            # Wait a little more in case the clock needed the last seconds.
            page.wait_for_timeout(4000)
            status = page.evaluate("document.getElementById('status').textContent")
            results["status_after_wait"] = status
            results["full_time_reached"] = "Full time" in status

            # Restart with R and confirm a fresh match starts.
            page.keyboard.press("r")
            page.wait_for_timeout(800)
            status = page.evaluate("document.getElementById('status').textContent")
            results["restart_status"] = status
            results["restarted"] = "Playing" in status
            browser.close()
        results["page_errors"] = errors
        results["failed_requests"] = failed
        print(json.dumps(results, indent=2))
        ok = (not errors and not failed and results.get("full_time_reached")
              and results.get("restarted"))
        print("E2E:", "PASS" if ok else "FAIL")
        return 0 if ok else 1
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except subprocess.TimeoutExpired:
            server.kill()


if __name__ == "__main__":
    sys.exit(main())
