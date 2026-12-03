#!/usr/bin/env python3
"""Makes a 1200x630 social share image (og.png) for a client from its config.
This is the picture that shows up when you text or post the website link.
It uses the same style preset fonts and brand colors as the website.

  python3 scripts/make-og.py clients/joes-plumbing      (folder that holds site.config.json)
"""
import base64, html, json, shutil, subprocess, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
folder = Path(sys.argv[1] if len(sys.argv) > 1 else ".").resolve()
cfg_file = folder / "site.config.json" if folder.is_dir() else folder
folder = cfg_file.parent
# Ask the site builder for the finished colors + fonts, so the image matches the site exactly.
js = "const {loadConfig}=require(process.argv[1]);const c=loadConfig(process.argv[2]);process.stdout.write(JSON.stringify({c,t:c.theme,f:c.preset.fonts,style:c.style}))"
info = json.loads(subprocess.run(["node", "-e", js, str(ROOT / "scripts/build.js"), str(cfg_file)], capture_output=True, text=True, check=True).stdout)
c, t, f, style = info["c"], info["t"], info["f"], info["style"]
font = lambda key: base64.b64encode((ROOT / f"template/assets/fonts/{f[key][0]}.woff2").read_bytes()).decode()
logo = ""
if c.get("logo") and (folder / c["logo"]).exists():
    lp = folder / c["logo"]
    mime = "image/svg+xml" if lp.suffix == ".svg" else f"image/{lp.suffix[1:].replace('jpg', 'jpeg')}"
    logo = f'<img src="data:{mime};base64,{base64.b64encode(lp.read_bytes()).decode()}">'
e = html.escape
upper = "uppercase" if style == "rugged" else "none"
radius = {"rugged": "0", "clean-fresh": "999px", "classic-trust": "3px"}.get(style, "12px")
rating = c.get("google", {}).get("rating")
since = f" · Since {c['founded']}" if c.get("founded") else ""
page = f"""<html><head><style>
@font-face{{font-family:D;src:url(data:font/woff2;base64,{font('display')})}}
@font-face{{font-family:B;src:url(data:font/woff2;base64,{font('body')})}}
body{{margin:0;width:1200px;height:630px;font-family:B;color:#fff;background:{t['dark']};display:flex;flex-direction:column;justify-content:space-between;padding:64px 72px;box-sizing:border-box;border-bottom:14px solid {t['accent']}}}
.top{{display:flex;align-items:center;gap:20px;font:600 34px D;text-transform:{upper}}} .top img{{width:76px;height:76px;object-fit:contain}}
.k{{font:700 22px B;letter-spacing:.12em;text-transform:uppercase;color:{t['accentOnDark']};margin:0 0 18px}}
h1{{font:700 76px/1.02 D;letter-spacing:-1px;margin:0;max-width:1000px;text-transform:{upper}}}
.row{{display:flex;gap:22px;align-items:center;font-size:26px;font-weight:700}}
.pill{{background:{t['accent']};color:{t['onAccent']};padding:14px 28px;border-radius:{radius}}}
.muted{{color:{t['onDarkMuted']};font-weight:600}}
</style></head><body>
<div class="top">{logo}<span>{e(c['businessName'])}</span></div>
<div><p class="k">{e(c['primaryTown'])}, {e(c['state'])}{since}</p><h1>{e(c.get('tradeLabel', c['trade']))} for {e(c['regionName'])}</h1></div>
<div class="row"><span class="pill">Call {e(c['phone'])}</span><span class="muted">{'★ ' + str(rating) + ' on Google · ' if rating else ''}Serving {len(c['towns'])} towns</span></div>
</body></html>"""
with sync_playwright() as p:
    try:
        b = p.chromium.launch()
    except Exception:
        b = p.chromium.launch(executable_path=shutil.which("google-chrome") or shutil.which("chromium"))
    pg = b.new_page(viewport={"width": 1200, "height": 630})
    pg.set_content(page)
    pg.evaluate("document.fonts.ready")
    out = folder / "og.png"
    pg.screenshot(path=str(out))
    b.close()
print(f"✓ saved {out.relative_to(ROOT) if out.is_relative_to(ROOT) else out}  (set \"ogImage\": \"og.png\" in the config)")
