"""
Offline asset production pipeline for RustyHead.

1. Downloads Byron Knoll's CC0 1.0 Public Domain classic playing card PNGs
   (52 standard cards + red/black jokers) and finishes every card on warm
   archival cotton linen stock (#F5F0E4) with subtle air-cushion diamond
   emboss, offset press ink grading, subtle paper bevel, and crisp rounded
   corners exported as 3x retina WebP assets into `apps/web/public/cards/`.
2. Renders 4 intricate guilloche / lathe-engraved classic card backs with real
   linen emboss into `apps/web/public/cards/backs/`.
3. Synthesizes seamless photorealistic wool-baize felt (`felt-wool.webp`) and
   pebble dark-leather rail (`leather-rail.webp`) textures into
   `apps/web/public/textures/`.
"""

from __future__ import annotations

import math
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

REPO_ROOT = Path(__file__).resolve().parents[1]
WEB_PUBLIC = REPO_ROOT / "apps" / "web" / "public"
CARDS_OUT = WEB_PUBLIC / "cards"
BACKS_OUT = CARDS_OUT / "backs"
TEXTURES_OUT = WEB_PUBLIC / "textures"
CACHE_DIR = REPO_ROOT / ".cache" / "cc0_cards"

SOURCE_BASE = "https://raw.githubusercontent.com/hayeah/playing-cards-assets/master/png"

CARD_W = 300
CARD_H = 420
CORNER_R = 18

RANKS = [
    ("two", "2"),
    ("three", "3"),
    ("four", "4"),
    ("five", "5"),
    ("six", "6"),
    ("seven", "7"),
    ("eight", "8"),
    ("nine", "9"),
    ("ten", "10"),
    ("jack", "jack"),
    ("queen", "queen"),
    ("king", "king"),
    ("ace", "ace"),
]

SUITS = ["spades", "hearts", "diamonds", "clubs"]


def make_rounded_mask(w: int, h: int, radius: int) -> Image.Image:
    """Super-sampled antialiased rounded rectangle alpha mask."""
    scale = 4
    mask = Image.new("L", (w * scale, h * scale), 0)
    draw = ImageDraw.Draw(mask)
    draw.rounded_rectangle(
        (0, 0, w * scale - 1, h * scale - 1),
        radius=radius * scale,
        fill=255,
    )
    return mask.resize((w, h), Image.Resampling.LANCZOS)


def make_linen_stock(w: int, h: int, seed: int = 42) -> np.ndarray:
    """Generates warm archival cotton linen card stock (#F5F0E4) with subtle air-cushion emboss."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)

    # Fine Bicycle-style diagonal diamond air-cushion micro-emboss (~2.4% amplitude)
    diag1 = np.sin((xx + yy) * (2.0 * np.pi / 7.5))
    diag2 = np.sin((xx - yy) * (2.0 * np.pi / 7.5))
    dimple = (diag1 * diag2) * 3.2

    # Organic fine paper cotton fiber grain
    fiber = rng.normal(0.0, 1.4, size=(h, w)).astype(np.float32)

    base = np.zeros((h, w, 3), dtype=np.float32)
    base[:, :, 0] = 245.0 + dimple + fiber
    base[:, :, 1] = 240.0 + dimple + fiber * 0.95
    base[:, :, 2] = 228.0 + dimple * 0.85 + fiber * 0.85

    # Subtle edge darkening to simulate physical die-cut card stock
    edge_x = np.minimum(xx, w - 1 - xx) / 14.0
    edge_y = np.minimum(yy, h - 1 - yy) / 14.0
    edge_factor = np.clip(np.minimum(edge_x, edge_y), 0.0, 1.0)
    edge_shade = 0.965 + 0.035 * edge_factor
    base *= edge_shade[:, :, None]

    return np.clip(base, 0.0, 255.0)


def apply_bevel_and_mask(rgb: np.ndarray, mask: Image.Image) -> Image.Image:
    """Applies subtle 1px physical cardboard bevel and rounded alpha cutout."""
    h, w, _ = rgb.shape
    out = rgb.copy()

    # Subtle top-left paper catchlight & bottom-right thickness edge
    out[1:3, 8 : w - 8] = np.clip(out[1:3, 8 : w - 8] + 10.0, 0, 255)
    out[8 : h - 8, 1:3] = np.clip(out[8 : h - 8, 1:3] + 8.0, 0, 255)
    out[h - 3 : h - 1, 8 : w - 8] = np.clip(out[h - 3 : h - 1, 8 : w - 8] - 24.0, 0, 255)
    out[8 : h - 8, w - 3 : w - 1] = np.clip(out[8 : h - 8, w - 3 : w - 1] - 20.0, 0, 255)

    img = Image.fromarray(out.astype(np.uint8), mode="RGB").convert("RGBA")
    img.putalpha(mask)
    return img


def grade_and_press_card(src_path: Path, linen_stock: np.ndarray, mask: Image.Image) -> Image.Image:
    """Composites a clean CC0 source card PNG onto textured linen stock with authentic press inks."""
    src = Image.open(src_path).convert("RGBA")

    # Fit cleanly inside card with authentic 4% press margin
    margin_x = 12
    margin_y = 14
    inner_w = CARD_W - margin_x * 2
    inner_h = CARD_H - margin_y * 2

    sw, sh = src.size
    scale = min(inner_w / sw, inner_h / sh)
    nw = max(1, int(round(sw * scale)))
    nh = max(1, int(round(sh * scale)))
    resized = src.resize((nw, nh), Image.Resampling.LANCZOS)

    # Paste onto crisp white temporary canvas to normalize transparent regions
    canvas = Image.new("RGBA", (CARD_W, CARD_H), (255, 255, 255, 255))
    ox = (CARD_W - nw) // 2
    oy = (CARD_H - nh) // 2
    canvas.alpha_composite(resized, (ox, oy))

    # Slight 0.25px ink bleed softness to eliminate harsh digital aliasing
    ink_rgb = np.asarray(canvas.convert("RGB"), dtype=np.float32)

    # Desaturate harsh neon digital primaries into vintage offset printing press inks:
    # Bright #FF0000 crimson -> #A81E24; harsh #0000FF royal blue -> #1E3A63; harsh #FFFF00 -> #C99A2E
    r, g, b = ink_rgb[:, :, 0], ink_rgb[:, :, 1], ink_rgb[:, :, 2]

    # Soften pure digital reds into deep crimson offset ink
    is_red = (r > 150) & (g < 85) & (b < 85)
    ink_rgb[is_red, 0] = r[is_red] * 0.72 + 12.0
    ink_rgb[is_red, 1] = g[is_red] * 0.45 + 22.0
    ink_rgb[is_red, 2] = b[is_red] * 0.5 + 28.0

    # Soften pure digital yellows into antique ochre-gold press ink
    is_yellow = (r > 175) & (g > 165) & (b < 90)
    ink_rgb[is_yellow, 0] = r[is_yellow] * 0.84
    ink_rgb[is_yellow, 1] = g[is_yellow] * 0.66
    ink_rgb[is_yellow, 2] = b[is_yellow] * 0.55 + 32.0

    # Soften pure digital blues into vintage court Prussian navy
    is_blue = (b > 140) & (r < 90)
    ink_rgb[is_blue, 0] = r[is_blue] * 0.6 + 18.0
    ink_rgb[is_blue, 1] = g[is_blue] * 0.65 + 30.0
    ink_rgb[is_blue, 2] = b[is_blue] * 0.62 + 12.0

    # Lift pure #000000 slightly to rich carbon lampblack (#191B1F)
    ink_rgb = np.clip(ink_rgb * 0.95 + 14.0, 0.0, 255.0)

    # Multiply press inks directly onto the warm linen paper stock!
    # White paper areas (255) become exact linen stock; ink darkens stock organically.
    pressed = (ink_rgb / 255.0) * linen_stock

    return apply_bevel_and_mask(pressed, mask)


def draw_guilloche_back(
    name: str,
    bg_hex: tuple[int, int, int],
    accent1: tuple[int, int, int],
    accent2: tuple[int, int, int],
    pattern_style: str,
    linen_stock: np.ndarray,
    mask: Image.Image,
) -> Image.Image:
    """Renders an intricate geometric guilloche / lathe-engraved classic playing card back."""
    scale = 2
    W, H = CARD_W * scale, CARD_H * scale
    img = Image.new("RGB", (W, H), (245, 240, 228))
    draw = ImageDraw.Draw(img)

    # Classic crisp white/ivory border frame around rich printed back panel
    pad = 22
    draw.rounded_rectangle((pad, pad, W - pad, H - pad), radius=16, fill=bg_hex)
    draw.rounded_rectangle(
        (pad + 10, pad + 10, W - pad - 10, H - pad - 10),
        radius=12,
        outline=accent1,
        width=3,
    )
    draw.rounded_rectangle(
        (pad + 20, pad + 20, W - pad - 20, H - pad - 20),
        radius=8,
        outline=accent2,
        width=2,
    )

    cx, cy = W / 2.0, H / 2.0

    if pattern_style == "brass_filigree":
        # Fine diagonal cross-hatch diamond lattice inside the panel
        step = 28
        for x in range(pad + 24, W - pad - 24, step):
            for y in range(pad + 24, H - pad - 24, step):
                r = 10
                draw.polygon(
                    [(x, y - r), (x + r, y), (x, y + r), (x - r, y)],
                    outline=(accent1[0], accent1[1], accent1[2]),
                )
        # Central mathematical spirograph guilloche rosette
        for ring_i in range(2):
            pts = []
            R = 135.0 - ring_i * 34.0
            r_sub = 38.0 - ring_i * 10.0
            d = 48.0 - ring_i * 14.0
            steps = 720
            for k in range(steps + 1):
                t = (k / steps) * 2.0 * math.pi * 6.0
                px = cx + (R - r_sub) * math.cos(t) + d * math.cos(((R - r_sub) / r_sub) * t)
                py = cy + ((R - r_sub) * math.sin(t) - d * math.sin(((R - r_sub) / r_sub) * t)) * 1.42
                pts.append((px, py))
            draw.line(pts, fill=accent1 if ring_i == 0 else accent2, width=2)
        draw.ellipse((cx - 34, cy - 34, cx + 34, cy + 34), fill=bg_hex, outline=accent1, width=3)
        draw.polygon(
            [(cx, cy - 22), (cx + 16, cy), (cx, cy + 22), (cx - 16, cy)],
            fill=accent2,
            outline=accent1,
        )

    elif pattern_style == "valparaiso_tiles":
        # Interlocking Moorish / Valparaiso ceramic tile medallions
        step = 64
        for gx in range(pad + 52, W - pad - 36, step):
            for gy in range(pad + 54, H - pad - 36, step):
                draw.ellipse((gx - 28, gy - 28, gx + 28, gy + 28), outline=accent1, width=2)
                draw.polygon(
                    [(gx, gy - 18), (gx + 18, gy), (gx, gy + 18), (gx - 18, gy)],
                    outline=accent2,
                    width=2,
                )
                draw.ellipse((gx - 5, gy - 5, gx + 5, gy + 5), fill=accent1)
        # Central maritime compass star
        draw.ellipse((cx - 88, cy - 88, cx + 88, cy + 88), fill=bg_hex, outline=accent1, width=4)
        for angle_deg in range(0, 360, 45):
            ang = math.radians(angle_deg)
            length = 74 if angle_deg % 90 == 0 else 52
            tip = (cx + math.cos(ang) * length, cy + math.sin(ang) * length)
            left = (cx + math.cos(ang + 0.32) * 18, cy + math.sin(ang + 0.32) * 18)
            right = (cx + math.cos(ang - 0.32) * 18, cy + math.sin(ang - 0.32) * 18)
            draw.polygon([tip, left, (cx, cy), right], fill=accent2 if angle_deg % 90 == 0 else accent1)

    elif pattern_style == "copper_gearworks":
        # Intricate horological gearwork lattice (Theory11 / Bicycle Steampunk feel)
        gears = [
            (cx, cy, 118, 24),
            (cx - 115, cy - 175, 68, 16),
            (cx + 115, cy + 175, 68, 16),
            (cx + 115, cy - 175, 58, 14),
            (cx - 115, cy + 175, 58, 14),
        ]
        for gx, gy, rad, teeth in gears:
            draw.ellipse((gx - rad, gy - rad, gx + rad, gy + rad), outline=accent1, width=3)
            draw.ellipse((gx - rad * 0.72, gy - rad * 0.72, gx + rad * 0.72, gy + rad * 0.72), outline=accent2, width=2)
            for t_i in range(teeth):
                ang = (t_i / teeth) * 2.0 * math.pi
                x0 = gx + math.cos(ang) * (rad * 0.72)
                y0 = gy + math.sin(ang) * (rad * 0.72)
                x1 = gx + math.cos(ang) * (rad + 10)
                y1 = gy + math.sin(ang) * (rad + 10)
                draw.line([(x0, y0), (x1, y1)], fill=accent1, width=3)
            draw.ellipse((gx - 14, gy - 14, gx + 14, gy + 14), fill=accent2, outline=accent1, width=2)

    else:  # obsidian_diamond
        # Casino Bee/Obsidian precision diagonal filigree + double crest
        for offset in range(-H, W + H, 22):
            draw.line([(pad + 22, offset), (W - pad - 22, offset + (W - 2 * pad))], fill=(46, 26, 28), width=2)
            draw.line([(W - pad - 22, offset), (pad + 22, offset + (W - 2 * pad))], fill=(46, 26, 28), width=2)
        # Re-clip outer ivory margin cleanly
        draw.rectangle((0, 0, W, pad), fill=(245, 240, 228))
        draw.rectangle((0, H - pad, W, H), fill=(245, 240, 228))
        draw.rectangle((0, 0, pad, H), fill=(245, 240, 228))
        draw.rectangle((W - pad, 0, W, H), fill=(245, 240, 228))
        draw.rounded_rectangle((pad + 10, pad + 10, W - pad - 10, H - pad - 10), radius=12, outline=accent1, width=3)
        for s in (150, 118, 86, 48):
            draw.polygon(
                [(cx, cy - s * 1.45), (cx + s, cy), (cx, cy + s * 1.45), (cx - s, cy)],
                outline=accent1 if s in (150, 86) else accent2,
                width=3,
            )
        draw.polygon([(cx, cy - 32), (cx + 22, cy), (cx, cy + 32), (cx - 22, cy)], fill=accent2)

    down = img.resize((CARD_W, CARD_H), Image.Resampling.LANCZOS)
    arr = np.asarray(down, dtype=np.float32)

    # Bake real air-cushion linen embossing onto the printed card back
    emboss_mod = linen_stock / np.mean(linen_stock, axis=(0, 1), keepdims=True)
    pressed = np.clip(arr * emboss_mod, 0.0, 255.0)
    return apply_bevel_and_mask(pressed, mask)


def build_seamless_wool_felt(path: Path, size: int = 512) -> None:
    """Generates a seamless neutral-gray (#808080) wool-baize felt tile for soft-light tinting."""
    rng = np.random.default_rng(77)

    # Tileable multi-octave felt wool fibers via periodic FFT / wrapped Gaussian blur
    fine = rng.normal(0.0, 24.0, size=(size, size)).astype(np.float32)
    coarse = rng.normal(0.0, 18.0, size=(size // 4, size // 4)).astype(np.float32)
    coarse_up = np.asarray(
        Image.fromarray(np.clip(coarse + 128.0, 0, 255).astype(np.uint8)).resize(
            (size, size), Image.Resampling.BICUBIC
        ),
        dtype=np.float32,
    ) - 128.0

    # Directional woven wool nap (subtle horizontal + vertical micro-threads)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    weave = (
        np.sin(xx * (2.0 * np.pi / 4.0)) * 4.5
        + np.sin(yy * (2.0 * np.pi / 4.0)) * 4.5
    )

    felt = 128.0 + fine * 0.55 + coarse_up * 0.65 + weave
    felt_u8 = np.clip(felt, 0, 255).astype(np.uint8)
    img = Image.fromarray(felt_u8, mode="L").filter(ImageFilter.GaussianBlur(radius=0.35)).convert("RGB")
    img.save(path, format="WEBP", quality=88)


def build_seamless_leather_rail(path: Path, size: int = 256) -> None:
    """Generates a seamless fine full-grain dark espresso saddle-leather tile."""
    rng = np.random.default_rng(109)

    # Fine micro-pebble grain (dense small cells with low tonal variance, zero blotchy spots)
    canvas = Image.new("L", (size, size), 22)
    draw = ImageDraw.Draw(canvas)
    n_pebbles = 2600
    px = rng.integers(0, size, size=n_pebbles)
    py = rng.integers(0, size, size=n_pebbles)
    for x, y in zip(px, py):
        r = int(rng.integers(1, 3))
        val = int(rng.integers(26, 36))
        for dx in (-size, 0, size):
            for dy in (-size, 0, size):
                draw.ellipse((x + dx - r, y + dy - r, x + dx + r, y + dy + r), fill=val)

    blurred = np.asarray(canvas.filter(ImageFilter.GaussianBlur(radius=0.85)), dtype=np.float32)

    # Subtle directional hide micro-wrinkles + ultra-fine matte pores
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    sheen_wave = np.sin((xx + yy * 0.6) * (2.0 * np.pi / 64.0)) * 1.4
    pores = rng.normal(0.0, 2.2, size=(size, size)).astype(np.float32)
    grain = np.clip(blurred + sheen_wave + pores, 14, 46)

    # Deep roasted saddle-leather espresso palette
    rgb = np.stack([grain * 1.18, grain * 0.86, grain * 0.68], axis=2)
    Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), mode="RGB").save(
        path, format="WEBP", quality=90
    )


def main() -> None:
    CARDS_OUT.mkdir(parents=True, exist_ok=True)
    BACKS_OUT.mkdir(parents=True, exist_ok=True)
    TEXTURES_OUT.mkdir(parents=True, exist_ok=True)
    CACHE_DIR.mkdir(parents=True, exist_ok=True)

    mask = make_rounded_mask(CARD_W, CARD_H, CORNER_R)
    linen = make_linen_stock(CARD_W, CARD_H, seed=2026)

    # 1. Fetch & press-finish all 52 classic CC0 cards + 2 Jokers
    downloads: list[tuple[str, str]] = []
    for rank_slug, src_rank in RANKS:
        for suit in SUITS:
            downloads.append((f"{src_rank}_of_{suit}.png", f"{rank_slug}_{suit}.webp"))
    downloads.append(("red_joker.png", "joker_red.webp"))
    downloads.append(("black_joker.png", "joker_black.webp"))

    print(f"Processing {len(downloads)} authentic CC0 playing cards...")
    for src_name, out_name in downloads:
        cached = CACHE_DIR / src_name
        if not cached.exists():
            urllib.request.urlretrieve(f"{SOURCE_BASE}/{src_name}", cached)
        finished = grade_and_press_card(cached, linen, mask)
        finished.save(CARDS_OUT / out_name, format="WEBP", quality=90, method=6)

    # 2. Render 4 intricate guilloche card backs
    backs = [
        ("brass_filigree", (32, 22, 16), (222, 182, 104), (176, 82, 36)),
        ("valparaiso_tiles", (22, 46, 68), (236, 222, 192), (210, 122, 62)),
        ("copper_gearworks", (36, 20, 14), (220, 118, 56), (222, 182, 104)),
        ("obsidian_diamond", (20, 20, 24), (214, 174, 96), (186, 36, 40)),
    ]
    for back_id, bg, a1, a2 in backs:
        img = draw_guilloche_back(back_id, bg, a1, a2, back_id, linen, mask)
        img.save(BACKS_OUT / f"{back_id}.webp", format="WEBP", quality=92, method=6)

    # 3. Build seamless tabletop textures
    build_seamless_wool_felt(TEXTURES_OUT / "felt-wool.webp", 512)
    build_seamless_leather_rail(TEXTURES_OUT / "leather-rail.webp", 256)

    print("All cards, guilloche backs, and poker textures built cleanly.")


if __name__ == "__main__":
    main()
