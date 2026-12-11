"""Draw the site icon (a right-skewed points distribution: cream bars, gold tail, on a green rounded square) and write
every size the site uses into public/: favicon.ico, favicon.svg, icon-48/96/192/512.png, apple-touch-icon.png.

Needs Pillow; the research repo's venv has it:
    $env:PYTHONUTF8=1; C:\\xfpl\\xFPL\\.venv\\Scripts\\python.exe -I scripts\\make_icons.py
Change the shape by editing GREEN/CREAM/GOLD, HEIGHTS or the layout fractions below, then rerun and deploy.
"""
from pathlib import Path

from PIL import Image, ImageDraw

PUBLIC = Path(__file__).resolve().parent.parent / "public"
GREEN, CREAM, GOLD = "#0b6e4f", "#f7f5f0", "#c48a3a"
HEIGHTS = [0.62, 1.0, 0.55, 0.30, 0.16]   # bar heights, tallest = 1; the right-skewed shape
TAIL = 2                                  # how many of the last bars are gold
RADIUS = 0.22                             # corner radius, fraction of the side
BOX = (0.14, 0.16, 0.86, 0.80)            # bar area: left, top, right, bottom (fractions)
GAP = 0.18                                # gap between bars, fraction of a bar slot


def bar_rects(side: float):
    x0, y0, x1, y1 = (v * side for v in BOX)
    slot = (x1 - x0) / len(HEIGHTS)
    for i, h in enumerate(HEIGHTS):
        yield (x0 + i * slot + slot * GAP / 2, y1 - h * (y1 - y0), x0 + (i + 1) * slot - slot * GAP / 2, y1,
               GOLD if i >= len(HEIGHTS) - TAIL else CREAM)


def draw(size: int, opaque: bool = False) -> Image.Image:
    S = 1024  # draw large, downsample for smooth edges
    im = Image.new("RGBA", (S, S), GREEN if opaque else (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if not opaque:
        d.rounded_rectangle([0, 0, S - 1, S - 1], radius=S * RADIUS, fill=GREEN)
    for bx0, by0, bx1, by1, c in bar_rects(S):
        d.rectangle([bx0, by0, bx1, by1], fill=c)
    return im.resize((size, size), Image.LANCZOS)


def svg() -> str:
    n = 32
    rects = "".join(f'<rect x="{a:.2f}" y="{b:.2f}" width="{c - a:.2f}" height="{e - b:.2f}" fill="{f}"/>'
                    for a, b, c, e, f in bar_rects(n))
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {n} {n}">'
            f'<rect width="{n}" height="{n}" rx="{n * RADIUS:.2f}" fill="{GREEN}"/>{rects}</svg>\n')


if __name__ == "__main__":
    draw(48).save(PUBLIC / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
    for n in (48, 96, 192, 512):
        draw(n).save(PUBLIC / f"icon-{n}.png")
    draw(180, opaque=True).convert("RGB").save(PUBLIC / "apple-touch-icon.png")  # iOS rounds the corners itself
    (PUBLIC / "favicon.svg").write_text(svg(), encoding="utf-8")
    print(f"icons written to {PUBLIC}")
