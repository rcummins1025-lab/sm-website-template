#!/usr/bin/env python3
"""QA screenshots: builds nothing, just serves each folder in ./out-examples and screenshots
the home page + first service page at desktop (1440x900) and phone (390x844) sizes into ./shots.

  python3 scripts/screenshots.py            (needs: pip install playwright, and Chrome or `playwright install chromium`)
"""
import json, os, re, shutil, socket, subprocess, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / "shots"
SIZES = {"desktop": (1440, 900), "mobile": (390, 844)}


def slugify(s):  # same rule as slugify() in scripts/build.js
    s = re.sub(r"[^a-z0-9]+", "-", s.lower().replace("&", " and "))
    return s.strip("-")


def free_port():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p


def launch(p):
    chrome = shutil.which("google-chrome") or shutil.which("chromium") or shutil.which("chromium-browser")
    try:
        return p.chromium.launch()
    except Exception:
        if not chrome:
            raise
        return p.chromium.launch(executable_path=chrome)


def main():
    SHOTS.mkdir(exist_ok=True)
    for old in SHOTS.glob("*.png"):
        old.unlink()
    sites = sorted(d for d in (ROOT / "out-examples").iterdir() if d.is_dir())
    with sync_playwright() as p:
        browser = launch(p)
        for site in sites:
            cfg = json.loads((ROOT / "examples" / site.name / "site.config.json").read_text())
            svc = cfg["services"][0].get("slug") or None
            port = free_port()
            srv = subprocess.Popen(["node", str(ROOT / "scripts/serve.js"), str(site), str(port)], stdout=subprocess.DEVNULL)
            time.sleep(0.6)
            try:
                page_paths = {"home": "/"}
                # find first service page folder
                svc_dir = svc or slugify(cfg["services"][0]["name"])
                page_paths["service"] = f"/services/{svc_dir}/"
                for label, (w, h) in SIZES.items():
                    ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=1, is_mobile=(label == "mobile"), has_touch=(label == "mobile"))
                    page = ctx.new_page()
                    for pname, path in page_paths.items():
                        page.goto(f"http://127.0.0.1:{port}{path}", wait_until="networkidle")
                        page.evaluate("document.fonts.ready")
                        base = SHOTS / f"{site.name}-{pname}-{label}"
                        page.screenshot(path=f"{base}.png")
                        page.screenshot(path=f"{base}-full.png", full_page=True)
                        print("saved", base.name)
                    ctx.close()
            finally:
                srv.terminate()
        browser.close()


if __name__ == "__main__":
    main()
