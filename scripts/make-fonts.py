#!/usr/bin/env python3
"""Developer tool (you do NOT need to run this). Rebuilds the small self-hosted font files in
template/assets/fonts/ from full Google Fonts .ttf files (all SIL Open Font License).

  python3 scripts/make-fonts.py /path/to/google-fonts-folder      (needs: pip install fonttools brotli)

Each font is cut down to Latin letters only and saved as .woff2, so pages stay fast.
"""
import io, sys
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools import subset

SRC = Path(sys.argv[1] if len(sys.argv) > 1 else "/usr/share/fonts/truetype/sand-box/google")
OUT = Path(__file__).resolve().parent.parent / "template/assets/fonts"
UNICODES = "U+0020-007E,U+00A0-00FF,U+0131,U+0152-0153,U+02C6,U+02DA,U+02DC,U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+2032-2033,U+2122,U+2190-2193,U+2212,U+2605,U+00B7"

# out name: (family folder, file, axis pins/limits)
FONTS = {
    "oswald": ("Oswald", "Oswald-VariableFont_wght.ttf", {"wght": (400, 700)}),
    "archivo": ("Archivo", "Archivo-VariableFont_wdth,wght.ttf", {"wdth": 100, "wght": (400, 800)}),
    "fraunces": ("Fraunces", "Fraunces-VariableFont_SOFT,WONK,opsz,wght.ttf", {"SOFT": 0, "WONK": 0, "opsz": 72, "wght": (400, 800)}),
    "fraunces-italic": ("Fraunces", "Fraunces-Italic-VariableFont_SOFT,WONK,opsz,wght.ttf", {"SOFT": 0, "WONK": 0, "opsz": 72, "wght": (400, 600)}),
    "franklin": ("Libre Franklin", "LibreFranklin-VariableFont_wght.ttf", {"wght": (400, 800)}),
    "fredoka": ("Fredoka", "Fredoka-VariableFont_wdth,wght.ttf", {"wdth": 100, "wght": (400, 700)}),
    "nunito-sans": ("Nunito Sans", "NunitoSans-VariableFont_YTLC,opsz,wdth,wght.ttf", {"YTLC": 500, "opsz": 12, "wdth": 100, "wght": (400, 800)}),
    "bricolage": ("Bricolage Grotesque", "BricolageGrotesque-VariableFont_opsz,wdth,wght.ttf", {"opsz": 48, "wdth": 100, "wght": (400, 800)}),
    "jakarta": ("Plus Jakarta Sans", "PlusJakartaSans-VariableFont_wght.ttf", {"wght": (300, 800)}),
    "caveat": ("Caveat", "Caveat-VariableFont_wght.ttf", {"wght": 600}),
    "marker": ("Permanent Marker", "PermanentMarker-Regular.ttf", {}),
    "homemade": ("Homemade Apple", "HomemadeApple-Regular.ttf", {}),
}

lic = ["Fonts in this folder are Latin subsets of the original free fonts (from Google Fonts).",
       "Each line shows the font, its copyright, and its license (SIL Open Font License 1.1 or Apache License 2.0).", ""]
for out, (fam, file, axes) in FONTS.items():
    f = TTFont(SRC / fam / file)
    lname = "Apache License 2.0" if "Apache" in (f["name"].getDebugName(13) or "") else "SIL Open Font License 1.1"
    if axes and "fvar" in f:
        f = instancer.instantiateVariableFont(f, axes)
        buf = io.BytesIO(); f.save(buf); buf.seek(0); f = TTFont(buf)  # round-trip avoids a fontTools subset bug
    opts = subset.Options(); opts.flavor = "woff2"; opts.layout_features = ["kern", "liga", "calt", "tnum", "lnum", "ccmp", "locl", "mark", "mkmk"]
    s = subset.Subsetter(opts); s.populate(unicodes=subset.parse_unicodes(UNICODES)); s.subset(f)
    f.flavor = "woff2"; f.save(OUT / f"{out}.woff2")
    cr = (f["name"].getDebugName(0) or "").strip()
    lic.append(f"{out}.woff2 — {fam}. {cr} License: {lname}.")
    print(f"{out}.woff2  {(OUT / f'{out}.woff2').stat().st_size // 1024} KB")
(OUT / "LICENSE.txt").write_text("\n".join(lic) + "\n")
