"""Rebuild public/physical-library.jpg from the books marked shelf: true.

Run after marking a book received:  python3 scripts/build-shelf-image.py
Needs Pillow (pip install pillow). Composites real covers from public/covers
onto the empty cabinet photo in scripts/assets/shelf-empty.jpg (three shelves).
"""
import json, math, re
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFilter


def trim(im):
    """Cut letterbox/padding bars (solid black or white edges) off a cover."""
    for c in ((0, 0, 0), (255, 255, 255)):
        diff = ImageChops.difference(im, Image.new("RGB", im.size, c)).convert("L")
        box = diff.point(lambda v: 255 if v > 28 else 0).getbbox()
        if box and (box[2] - box[0]) * (box[3] - box[1]) > 0.3 * im.width * im.height:
            im = im.crop(box)
    return im


ROOT = Path(__file__).resolve().parent.parent
src = (ROOT / "src/data/books.ts").read_text()
arr = src[src.index("export const books"):]
arr = arr[arr.index("= [") + 2:]
books = [b for b in json.JSONDecoder().raw_decode(arr)[0] if b.get("shelf") and b.get("cover")]

bg = Image.open(ROOT / "scripts/assets/shelf-empty.jpg").convert("RGB")
W, H = bg.size
s = W / 1024  # layout measured on a 1024-wide copy of the background
# (top of free space, shelf surface) for each of the three shelves
ROWS = [(30, 244), (268, 482), (500, 706)]
X0, X1 = 118 * s, 912 * s
per_row = max(1, math.ceil(len(books) / len(ROWS)))
slot = (X1 - X0) / per_row
max_w = slot * 0.84
for r, (top, floor) in enumerate(ROWS):
    row = books[r * per_row:(r + 1) * per_row]
    max_h = (floor - top) * s * 0.80
    for i, b in enumerate(row):
        im = Image.open(ROOT / "public" / b["cover"].lstrip("/")).convert("RGB")
        im = trim(im)
        k = min(max_w / im.width, max_h / im.height)
        im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
        cx = X0 + slot * (i + 0.5 + (per_row - len(row)) / 2)
        x, y = round(cx - im.width / 2), round(floor * s - im.height)
        sh = Image.new("L", (im.width + 40, im.height + 40), 0)
        ImageDraw.Draw(sh).rectangle([20, 20, 20 + im.width, 20 + im.height], fill=150)
        sh = sh.filter(ImageFilter.GaussianBlur(10))
        bg.paste((15, 8, 4), (x - 20 + 6, y - 20 + 2), sh)
        bg.paste(im, (x, y))
out = ROOT / "public/physical-library.jpg"
bg.save(out, quality=86, optimize=True, progressive=True)
print(f"{len(books)} covers -> {out.relative_to(ROOT)} ({W}x{H})")
