"""Draw the site icon (a right-skewed points distribution in the print edition's three distribution tones -- blank sand,
return blue-grey, haul vermilion -- on a newsprint baseline, on an ink rounded square) and write every size the site uses
into public/: favicon.ico, favicon.svg, icon-48/96/192/512.png, apple-touch-icon.png. Also writes the square social avatar
to ../branding/avatar.png. Small sizes (48 px and under, and the SVG favicon) use a 5-bar version so the bars stay apart.

Needs Pillow; the research repo's venv has it:
    $env:PYTHONUTF8=1; C:\\xfpl\\xFPL\\.venv\\Scripts\\python.exe -I scripts\\make_icons.py
Change the shape by editing the colours, BIG/SMALL or the layout fractions below, then rerun and deploy.
"""
from pathlib import Path

from PIL import Image, ImageDraw

PUBLIC = Path(__file__).resolve().parent.parent / "public"
INK, NEWS = "#1c1915", "#f4f0e6"
TONES = ["#c3b9a5", "#7d93a6", "#e5674b"]            # blank / return / haul, as in the site's sparklines
BIG = ([0.40, 1.0, 0.62, 0.30, 0.44, 0.27, 0.17], [0, 0, 0, 1, 1, 2, 2])   # bar heights (tallest = 1), tone per bar
SMALL = ([0.42, 1.0, 0.58, 0.44, 0.24], [0, 0, 1, 1, 2])
RADIUS = 0.22                             # corner radius, fraction of the side
BOX = (0.195, 0.22, 0.805, 0.72)          # bar area: left, top, right, bottom (fractions); fits inside a circle crop
GAP = 0.22                                # gap between bars, fraction of a bar slot
RULE = 0.02                               # baseline rule thickness, fraction of the side


def bar_rects(side: float, shape=BIG):
    heights, tones = shape
    x0, y0, x1, y1 = (v * side for v in BOX)
    slot = (x1 - x0) / len(heights)
    for i, h in enumerate(heights):
        yield (x0 + i * slot + slot * GAP / 2, y1 - h * (y1 - y0), x0 + (i + 1) * slot - slot * GAP / 2, y1, TONES[tones[i]])
    yield (x0 - slot * 0.1, y1 + side * RULE, x1 + slot * 0.1, y1 + side * RULE * 2.2, NEWS)




def draw(size: int, opaque: bool = False) -> Image.Image:
    S = 1024  # draw large, downsample for smooth edges
    im = Image.new("RGBA", (S, S), INK if opaque else (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if not opaque:
        d.rounded_rectangle([0, 0, S - 1, S - 1], radius=S * RADIUS, fill=INK)
    for bx0, by0, bx1, by1, c in bar_rects(S, SMALL if size <= 48 else BIG):
        d.rectangle([bx0, by0, bx1, by1], fill=c)
    return im.resize((size, size), Image.LANCZOS)


def svg() -> str:
    n = 32
    rects = "".join(f'<rect x="{a:.2f}" y="{b:.2f}" width="{c - a:.2f}" height="{e - b:.2f}" fill="{f}"/>'
                    for a, b, c, e, f in bar_rects(n, SMALL))
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {n} {n}">'
            f'<rect width="{n}" height="{n}" rx="{n * RADIUS:.2f}" fill="{INK}"/>{rects}</svg>\n')


if __name__ == "__main__":
    draw(48).save(PUBLIC / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
    for n in (48, 96, 192, 512):
        draw(n).save(PUBLIC / f"icon-{n}.png")
    draw(180, opaque=True).convert("RGB").save(PUBLIC / "apple-touch-icon.png")  # iOS rounds the corners itself
    (PUBLIC / "favicon.svg").write_text(svg(), encoding="utf-8")
    brand = PUBLIC.parent.parent / "branding"
    brand.mkdir(exist_ok=True)
    draw(800, opaque=True).convert("RGB").save(brand / "avatar.png")      # X and Bluesky crop it to a circle
    print(f"icons written to {PUBLIC}")
