#!/usr/bin/env python3
"""StelNote 공유 카드(og.png) 생성 스크립트.

사용:  python3 tools/make_og.py
결과:  assets/img/og.png (1200 x 630)
필요:  Pillow, Noto Sans CJK KR / Liberation Sans 폰트
"""
import math
import random

from PIL import Image, ImageDraw, ImageFont

W, H = 1200, 630
KO = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.otf"
LAT = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"
MONO = "/usr/share/fonts/truetype/liberation/LiberationMono-Bold.ttf"

P1, P2, P3 = (169, 229, 255), (173, 151, 243), (244, 165, 194)


def lerp(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def background():
    img = Image.new("RGB", (W, H), (5, 6, 15))
    px = img.load()
    for y in range(H):
        for x in range(W):
            t = y / H
            px[x, y] = lerp((9, 11, 26), (5, 6, 14), t)

    # nebula glows
    glow = Image.new("RGB", (W, H), (0, 0, 0))
    g = glow.load()
    blobs = [
        (W * 0.14, H * 0.10, 420, P2, 0.55),
        (W * 0.86, H * 0.18, 380, P1, 0.40),
        (W * 0.92, H * 0.88, 360, P3, 0.35),
        (W * 0.30, H * 0.95, 420, P2, 0.28),
    ]
    for cx, cy, r, col, k in blobs:
        for y in range(0, H, 2):
            for x in range(0, W, 2):
                d = math.hypot(x - cx, y - cy) / r
                if d < 1:
                    a = (1 - d) ** 2.4 * k
                    g[x, y] = tuple(min(255, g[x, y][c] + int(col[c] * a)) for c in range(3))
    img = Image.blend(img, Image.blend(img, glow, 0.85), 0.75)
    return img


def stars(img, n=260, seed=7):
    d = ImageDraw.Draw(img, "RGBA")
    rnd = random.Random(seed)
    for _ in range(n):
        x, y = rnd.uniform(0, W), rnd.uniform(0, H)
        r = rnd.uniform(0.5, 1.8)
        a = rnd.randint(70, 230)
        tint = rnd.choice([(255, 255, 255), (200, 220, 255), (255, 225, 240)])
        d.ellipse((x - r, y - r, x + r, y + r), fill=tint + (a,))
    # a few bright stars with cross glare
    for x, y, r, col in [(1075, 320, 11, P1), (1010, 96, 9, P3), (1140, 468, 12, P3), (58, 300, 7, P1)]:
        d.ellipse((x - r, y - r, x + r, y + r), fill=col + (235,))
        d.line((x - r * 2.6, y, x + r * 2.6, y), fill=col + (90,), width=2)
        d.line((x, y - r * 2.6, x, y + r * 2.6), fill=col + (90,), width=2)
    return img


def grid(img):
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for x in range(0, W, 88):
        d.line((x, 0, x, H), fill=(255, 255, 255, 10))
    for y in range(0, H, 88):
        d.line((0, y, W, y), fill=(255, 255, 255, 10))
    img.alpha_composite(layer) if img.mode == "RGBA" else img.paste(
        Image.alpha_composite(img.convert("RGBA"), layer).convert("RGB"), (0, 0)
    )
    return img


def gradient_text(base, xy, text, font, colors, anchor="la"):
    mask = Image.new("L", base.size, 0)
    ImageDraw.Draw(mask).text(xy, text, font=font, fill=255, anchor=anchor)
    w = int(mask.getbbox()[2] - mask.getbbox()[0]) + 8
    grad = Image.new("RGB", base.size, (0, 0, 0))
    gd = grad.load()
    for x in range(base.size[0]):
        t = min(1, max(0, (x - xy[0]) / max(1, w)))
        col = lerp(colors[0], colors[1], t) if t < 0.5 else lerp(colors[1], colors[2], (t - 0.5) * 2)
        for y in range(base.size[1]):
            gd[x, y] = col
    glow = base.filter(__import__("PIL.ImageFilter", fromlist=["ImageFilter"]).GaussianBlur(24))
    base.paste(grad, (0, 0), mask)
    return base


def build():
    img = background().convert("RGBA")
    img = grid(img)
    img = stars(img)
    d = ImageDraw.Draw(img, "RGBA")

    f_eyebrow = ImageFont.truetype(MONO, 22)
    f_title = ImageFont.truetype(LAT, 148)
    f_ko = ImageFont.truetype(KO, 52)
    f_sub = ImageFont.truetype(KO, 27)
    f_badge = ImageFont.truetype(KO, 24)

    x = 92
    # eyebrow
    d.text((x, 106), "STELLIVE  FAN  NOTE", font=f_eyebrow, fill=(169, 229, 255, 210))

    # big latin title with gradient
    gradient_text(img, (x - 6, 150), "StelNote", f_title, (P1, P2, P3))

    # korean name
    d.text((x, 330), "스텔 노트", font=f_ko, fill=(255, 255, 255, 245))

    # divider
    d.line((x, 410, x + 700, 410), fill=(255, 255, 255, 40), width=1)

    d.text((x, 436), "생일 D-DAY  ·  멤버 도감 14명  ·  스텔라이브 연혁", font=f_sub, fill=(214, 216, 235, 235))
    d.text((x, 478), "공식 채널·팬 도구 링크  ·  오늘의 추천곡", font=f_sub, fill=(214, 216, 235, 235))

    # badge
    label = "비공식 팬 제작  ·  UNOFFICIAL"
    tw = d.textlength(label, font=f_badge)
    d.rounded_rectangle((x, 538, x + tw + 44, 586), radius=24, fill=(14, 16, 34, 190),
                        outline=(169, 229, 255, 80), width=1)
    d.text((x + 22, 550), label, font=f_badge, fill=(232, 236, 255, 240))

    # url
    d.text((W - 92, 556), "panda-lror7l.github.io/stellive-portal", font=ImageFont.truetype(MONO, 20),
           fill=(180, 186, 214, 170), anchor="ra")

    img.convert("RGB").save("assets/img/og.png", optimize=True)
    print("assets/img/og.png saved")


if __name__ == "__main__":
    build()
