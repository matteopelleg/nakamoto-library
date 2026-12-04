"""Rebuild public/physical-library.jpg from the books marked shelf: true.

Run after marking a book received:
    python3 scripts/build-shelf-image.py [output.jpg]
Needs Pillow and numpy. Takes the real covers in public/covers and renders them
as standing books (spine side, perspective, warm shelf light, contact and wall
shadows) onto the empty three-shelf cabinet photo in scripts/assets/shelf-empty.jpg.
"""
import json, math, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SCALE = 1.5  # render bigger than the background so covers stay sharp full size

# Measured on a 1024-wide copy of the background: (top of free space, shelf surface)
ROWS = [(30, 244.5), (268, 483.5), (500, 707)]
X0, X1 = 122, 908


def load_books():
    src = (ROOT / "src/data/books.ts").read_text()
    arr = src[src.index("export const books"):]
    arr = arr[arr.index("= [") + 2:]
    books = json.JSONDecoder().raw_decode(arr)[0]
    books = [b for b in books if b.get("shelf") and b.get("cover")]
    return sorted(books, key=lambda b: b.get("date") or "")


def edge_color(im):
    a = np.asarray(im).astype(int)
    edge = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]])
    return tuple(int(v) for v in np.median(edge, axis=0)), edge.std(axis=0).mean()


def bar_trim(a):
    """Box after peeling off solid near-black or near-white bars from each side."""
    def solid(line):
        m = line.mean(axis=0)
        return line.std(axis=0).mean() < 6 and (m.max() < 30 or m.min() > 246)
    t, btm, l, r = 0, a.shape[0], 0, a.shape[1]
    while t < btm - 10 and solid(a[t, l:r]): t += 1
    while btm > t + 10 and solid(a[btm - 1, l:r]): btm -= 1
    while l < r - 10 and solid(a[t:btm, l]): l += 1
    while r > l + 10 and solid(a[t:btm, r - 1]): r -= 1
    return l, t, r, btm


def clean_cover(path):
    im = Image.open(path)
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        box = im.getchannel("A").point(lambda v: 255 if v > 20 else 0).getbbox()
        if box:
            im = im.crop(box)  # transparent padding is never part of the cover
        bg = Image.new("RGBA", im.size, (0, 0, 0, 255))
        im = Image.alpha_composite(bg, im)
    im = im.convert("RGB")
    if 0.55 <= im.width / im.height <= 0.8:
        return im
    a = np.asarray(im).astype(int)
    l, t, r, b = bar_trim(a)
    ratio = (r - l) / (b - t)
    # Only accept the trim if what is left is still shaped like a book cover;
    # otherwise the plain colour is part of the cover itself.
    if 0.55 <= ratio <= 0.8 and (r - l) > 0.4 * im.width:
        return im.crop((l, t, r, b))
    if im.width / im.height > 0.8:
        # Square art of a cover on a plain background: extend it to book shape.
        color, _ = edge_color(im)
        h = round(im.width / 0.66)
        canvas = Image.new("RGB", (im.width, h), color)
        canvas.paste(im, (0, (h - im.height) // 2))
        return canvas
    return im


def coeffs(dst, src):
    m = []
    for (x, y), (u, v) in zip(dst, src):
        m.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        m.append([0, 0, 0, x, y, 1, -v * x, -v * y])
    return np.linalg.solve(np.array(m, float), np.array(src, float).reshape(8)).tolist()


def warp(im, quad, size):
    """Map im's corners onto quad (tl, tr, br, bl) in an RGBA canvas of size."""
    w, h = im.size
    src = [(0, 0), (w, 0), (w, h), (0, h)]
    out = im.convert("RGBA").transform(size, Image.PERSPECTIVE, coeffs(quad, src), Image.BICUBIC)
    mask = Image.new("L", size, 0)
    ImageDraw.Draw(mask).polygon(quad, fill=255)
    out.putalpha(ImageChops.multiply(out.getchannel("A"), mask))
    return out


def shade(im, top=1.0, bottom=0.82, left=0.9, right=1.0):
    a = np.asarray(im).astype(float)
    h, w = a.shape[:2]
    gy = np.linspace(top, bottom, h)[:, None]
    gx = np.linspace(left, right, w)[None, :]
    g = (gy * gx)[..., None]
    warm = np.array([1.0, 0.93, 0.82])  # match the amber shelf lighting
    a = a * g * warm * 0.9 + np.array([18, 9, 2])
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def render_book(cover, H, aspect):
    w = round(H * aspect)
    face = cover.resize((w, H), Image.LANCZOS)
    face = ImageEnhance.Contrast(face).enhance(0.95)
    face = shade(face)
    sp = max(4, round(w * 0.075))  # visible spine depth
    d = max(2, round(H * 0.018))   # far-edge foreshortening
    W = w + sp
    # spine: a darker strip built from the cover's left edge colour
    col = np.asarray(cover.resize((1, 1))).reshape(3).astype(float)
    spine = Image.new("RGB", (sp, H), tuple(int(c * 0.45) for c in col))
    spine = shade(spine, 0.9, 0.7, 0.7, 1.0)
    book = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    book.alpha_composite(warp(spine, [(0, d), (sp, 0), (sp, H), (0, H)], (W, H)))
    book.alpha_composite(warp(face, [(sp, 0), (W, d), (W, H), (sp, H)], (W, H)))
    dr = ImageDraw.Draw(book)
    dr.line([(sp, 0), (sp, H - 1)], fill=(255, 236, 205, 90), width=1)   # front edge highlight
    dr.line([(sp + 1, 0), (W - 1, d)], fill=(255, 230, 190, 70), width=1)  # top edge highlight
    dr.line([(W - 1, d), (W - 1, H - 1)], fill=(0, 0, 0, 90), width=1)
    return book, sp


def main():
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "public/physical-library.jpg"
    books = load_books()
    base = Image.open(ROOT / "scripts/assets/shelf-empty.jpg").convert("RGB")
    s = base.width * SCALE / 1024
    bg = base.resize((round(base.width * SCALE), round(base.height * SCALE)), Image.LANCZOS).convert("RGBA")
    per_row = max(1, math.ceil(len(books) / len(ROWS)))
    for r, (top, floor) in enumerate(ROWS):
        row = books[r * per_row:(r + 1) * per_row]
        if not row:
            continue
        covers = [clean_cover(ROOT / "public" / b["cover"].lstrip("/")) for b in row]
        aspects = [min(0.72, max(0.62, c.width / c.height)) for c in covers]
        slots = max(per_row, len(row))
        fit_w = (X1 - X0) * s * 0.94 / (sum(aspects) * 1.075 + 0.1 * (slots - 1) + (slots - len(row)) * 0.75)
        H = round(min((floor - top) * s * 0.8, fit_w))
        rendered = [render_book(c, H, a) for c, a in zip(covers, aspects)]
        total = sum(bk.width for bk, _ in rendered)
        gap = min(H * 0.1, ((X1 - X0) * s - total) / max(1, len(rendered) - 1))
        x = (X0 + X1) / 2 * s - (total + gap * (len(rendered) - 1)) / 2
        fy = round(floor * s)
        layer = Image.new("RGBA", bg.size, (0, 0, 0, 0))
        shadow = Image.new("L", bg.size, 0)
        sd = ImageDraw.Draw(shadow)
        for bk, sp in rendered:
            xi = round(x)
            # faint cast shadow on the back wall, up and to the right of the book
            sd.rectangle([xi + sp + H * 0.05, fy - H * 1.02, xi + bk.width + H * 0.07, fy - H * 0.05], fill=70)
            layer.alpha_composite(bk, (xi, fy - H))
            x += bk.width + gap
        shadow = shadow.filter(ImageFilter.GaussianBlur(H * 0.06))
        contact = Image.new("L", bg.size, 0)
        cd = ImageDraw.Draw(contact)
        x = (X0 + X1) / 2 * s - (total + gap * (len(rendered) - 1)) / 2
        for bk, sp in rendered:
            cd.rectangle([x + 2, fy - 3, x + bk.width + H * 0.04, fy + 3], fill=200)
            x += bk.width + gap
        contact = contact.filter(ImageFilter.GaussianBlur(4))
        dark = Image.new("RGBA", bg.size, (20, 9, 3, 255))
        bg = Image.composite(dark, bg, shadow)
        bg = Image.composite(dark, bg, contact)
        bg.alpha_composite(layer)
    bg.convert("RGB").save(out, quality=88, optimize=True, progressive=True)
    print(f"{len(books)} books -> {out} ({bg.width}x{bg.height})")


if __name__ == "__main__":
    main()
