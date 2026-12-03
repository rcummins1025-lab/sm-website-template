#!/usr/bin/env python3
"""Original, clearly-fake job photos for the sample businesses.
Drawn with shapes and textures only — not photographs of real homes, and not
copied from any live site. Used so the template's photo layouts have something
to show in the examples."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance
import math, random

ROOT = Path(__file__).resolve().parent.parent

def noise(im, amt=12, seed=1):
    rng = random.Random(seed)
    px = im.load()
    w, h = im.size
    for _ in range(w * h // 18):
        x, y = rng.randrange(w), rng.randrange(h)
        r, g, b = px[x, y][:3]
        d = rng.randint(-amt, amt)
        px[x, y] = (max(0, min(255, r + d)), max(0, min(255, g + d)), max(0, min(255, b + d)))
    return im

def grad(size, c1, c2, vertical=True):
    im = Image.new('RGB', size)
    w, h = size
    px = im.load()
    steps = h if vertical else w
    for i in range(steps):
        t = i / max(1, steps - 1)
        col = tuple(int(c1[k] + (c2[k] - c1[k]) * t) for k in range(3))
        if vertical:
            for x in range(w):
                px[x, i] = col
        else:
            for y in range(h):
                px[i, y] = col
    return im

def ellipse(draw, box, fill, outline=None):
    draw.ellipse(box, fill=fill, outline=outline)

def house(draw, x, y, w, h, wall, roof, trim):
    # simple house block + roof
    draw.polygon([(x, y + h * 0.32), (x + w / 2, y), (x + w, y + h * 0.32)], fill=roof)
    draw.rectangle([x + 8, y + h * 0.30, x + w - 8, y + h], fill=wall)
    # windows
    ww, wh = int(w * 0.16), int(h * 0.18)
    for i, j in ((0.18, 0.42), (0.58, 0.42), (0.18, 0.68), (0.58, 0.68)):
        draw.rectangle([x + w * i, y + h * j, x + w * i + ww, y + h * j + wh], fill=trim)
    # door
    draw.rectangle([x + w * 0.42, y + h * 0.62, x + w * 0.58, y + h], fill=(40, 36, 32))

def save(im, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    im = im.filter(ImageFilter.SMOOTH)
    im = ImageEnhance.Contrast(im).enhance(1.05)
    im.save(path, 'JPEG', quality=84, optimize=True)
    print(path.relative_to(ROOT), path.stat().st_size)

# --- scene builders (all original illustrations) ---

def sky_lawn_drive(size, seed, sky, grass, drive, mulch=None, house_cols=None, trees=True, wet=False):
    rng = random.Random(seed)
    w, h = size
    im = grad(size, sky[0], sky[1], True)
    d = ImageDraw.Draw(im)
    # ground
    ground_y = int(h * 0.52)
    d.rectangle([0, ground_y, w, h], fill=grass)
    # driveway wedge
    d.polygon([(int(w * 0.35), h), (w, int(h * 0.58)), (w, h)], fill=drive)
    if wet:
        d.polygon([(int(w * 0.5), h), (w, int(h * 0.7)), (w, h)], fill=tuple(min(255, c + 25) for c in drive))
    if mulch:
        d.polygon([(0, int(h * 0.62)), (int(w * 0.42), int(h * 0.58)), (int(w * 0.42), h), (0, h)], fill=mulch)
        # plants as dots
        for _ in range(18):
            px, py = rng.randint(10, int(w * 0.38)), rng.randint(int(h * 0.6), h - 20)
            r = rng.randint(8, 22)
            ellipse(d, [px - r, py - r, px + r, py + r], (38 + rng.randint(0, 40), 80 + rng.randint(0, 50), 36))
    if house_cols:
        house(d, int(w * 0.08), int(h * 0.18), int(w * 0.46), int(h * 0.48), *house_cols)
    if trees:
        for i, tx in enumerate((0.72, 0.88)):
            x = int(w * tx)
            d.rectangle([x - 8, int(h * 0.42), x + 8, int(h * 0.62)], fill=(70, 48, 30))
            ellipse(d, [x - 55, int(h * 0.18), x + 55, int(h * 0.5)], (30 + i * 10, 90 + i * 12, 40))
    return noise(im, 14, seed)

def close_surface(size, seed, base, streak=None, clean=False):
    rng = random.Random(seed)
    im = grad(size, base, tuple(max(0, c - 30) for c in base), False)
    d = ImageDraw.Draw(im)
    w, h = size
    # planks or concrete seams
    for i in range(0, w, 70):
        d.line([(i, 0), (i, h)], fill=tuple(max(0, c - 40) for c in base), width=3)
    if streak and not clean:
        for _ in range(40):
            x = rng.randint(0, w)
            y0,y1=sorted([rng.randint(0,h), rng.randint(0,h)]); d.ellipse([x, y0, x + rng.randint(20, 90), max(y0+8,y1)], fill=streak)
    if clean:
        # subtle sheen
        overlay = Image.new('RGB', size, tuple(min(255, c + 40) for c in base))
        im = Image.blend(im, overlay, 0.2)
        d = ImageDraw.Draw(im)
    return noise(im, 10, seed)

def machine_close(size, seed, dark=True):
    rng = random.Random(seed)
    bg = (30, 34, 38) if dark else (210, 214, 218)
    im = Image.new('RGB', size, bg)
    d = ImageDraw.Draw(im)
    w, h = size
    # coils / blades
    cx, cy = w // 2, h // 2
    for r in range(40, min(w, h) // 2, 18):
        col = (80 + r // 4, 86, 90) if dark else (160, 164, 170)
        d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=col, width=8)
        if dark:
            d.arc([cx - r, cy - r, cx + r, cy + r], rng.randint(0, 180), rng.randint(180, 360), fill=(140, 90, 40), width=6)
    return noise(im, 16, seed)

def pipe_trench(size, seed, dirt, pipe):
    im = grad(size, (90, 90, 95), (50, 48, 44))
    d = ImageDraw.Draw(im)
    w, h = size
    d.rectangle([0, int(h * 0.35), w, h], fill=dirt)
    d.rectangle([0, int(h * 0.58), w, int(h * 0.72)], fill=pipe)
    d.ellipse([int(w * 0.7), int(h * 0.54), int(w * 0.86), int(h * 0.76)], fill=tuple(max(0, c - 30) for c in pipe))
    return noise(im, 18, seed)

def tank_utility(size, seed, wall, tank):
    im = grad(size, (200, 198, 190), wall)
    d = ImageDraw.Draw(im)
    w, h = size
    # tank
    d.rounded_rectangle([int(w * 0.28), int(h * 0.18), int(w * 0.72), int(h * 0.88)], radius=40, fill=tank)
    d.rectangle([int(w * 0.46), int(h * 0.08), int(w * 0.54), int(h * 0.2)], fill=(80, 80, 84))
    return noise(im, 12, seed)


def main():
    W, H = 1200, 800

    # Ridgeline (orange/dark plumbing)
    R = ROOT / 'examples' / 'ridgeline-plumbing' / 'photos'
    hero = sky_lawn_drive((W, H), 11, ((70, 90, 110), (180, 190, 200)), (70, 88, 58), (70, 68, 66),
                          mulch=(58, 38, 24), house_cols=((210, 206, 198), (70, 48, 36), (160, 190, 210)))
    save(hero, R / 'hero.jpg')
    save(pipe_trench((W, H), 21, (92, 70, 42), (80, 86, 70)), R / 'job-sewer.jpg')
    save(tank_utility((W, H), 22, (186, 180, 172), (70, 78, 86)), R / 'job-heater.jpg')
    save(pipe_trench((W, H), 23, (60, 58, 54), (50, 56, 62)), R / 'job-camera.jpg')
    # drain before/after: clogged vs clear "surface"
    save(close_surface((W, H), 24, (90, 82, 70), streak=(40, 36, 28), clean=False), R / 'drain-before.jpg')
    save(close_surface((W, H), 25, (170, 168, 164), streak=None, clean=True), R / 'drain-after.jpg')

    # Clearwater (fresh / water / mini-split)
    C = ROOT / 'examples' / 'clearwater-mini-split' / 'photos'
    save(sky_lawn_drive((W, H), 31, ((140, 190, 210), (230, 240, 245)), (90, 140, 90), (180, 182, 176),
                        house_cols=((245, 245, 248), (90, 100, 110), (80, 140, 180)), trees=True), C / 'hero.jpg')
    save(machine_close((W, H), 32, dark=True), C / 'wheel-before.jpg')
    save(machine_close((W, H), 33, dark=False), C / 'wheel-after.jpg')
    save(close_surface((W, H), 34, (160, 190, 200), clean=True), C / 'condenser.jpg')
    # extra service card photos
    save(sky_lawn_drive((W, H), 35, ((160, 200, 220), (240, 246, 250)), (80, 130, 85), (200, 200, 198), trees=False), C / 'house-side.jpg')

    # Summit (classic HVAC, warm)
    S = ROOT / 'examples' / 'summit-air-hvac' / 'photos'
    save(sky_lawn_drive((W, H), 41, ((120, 140, 170), (220, 210, 190)), (60, 90, 50), (90, 88, 84),
                        house_cols=((200, 170, 140), (80, 40, 30), (220, 220, 230))), S / 'hero.jpg')
    save(close_surface((W, H), 42, (140, 150, 160), clean=True), S / 'heat-pump.jpg')
    save(tank_utility((W, H), 43, (190, 180, 165), (90, 70, 55)), S / 'boiler.jpg')
    save(sky_lawn_drive((W, H), 44, ((90, 100, 120), (180, 170, 150)), (50, 70, 40), (80, 78, 74), trees=True), S / 'fall-house.jpg')
    print('ok')

if __name__ == "__main__":
    main()
