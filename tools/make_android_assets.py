"""Generate the Android launcher icons and splash screens for the Capacitor APK (no dependency).

Usage:  python tools/make_android_assets.py      (run after `npx cap add android`)
- mipmap-*/ic_launcher.png, ic_launcher_round.png : legacy icons (48..192 px)
- mipmap-*/ic_launcher_foreground.png             : adaptive icon foreground (108..432 px, 66 % safe zone)
- drawable*/splash.png                            : splash screens, same size as Capacitor's defaults
- values/ic_launcher_background.xml               : adaptive icon background colour
"""
import os
import re
import struct
import zlib

from make_icons import BG, board_color
import math

RES = os.path.join(os.path.dirname(__file__), "..", "android", "app", "src", "main", "res")
DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}


def png(w, h, board_radius, round_mask=False):
    """Board centred on a dark background. round_mask: transparent outside the inscribed circle."""
    cx, cy = w / 2, h / 2
    rows = []
    for y in range(h):
        row = bytearray([0])
        for x in range(w):
            # fast path: far outside the board (most of a splash screen) = plain background
            if not round_mask and math.hypot(x + 0.5 - cx, y + 0.5 - cy) > board_radius * 1.12 + 2:
                row += bytes([*BG, 255])
                continue
            acc = [0, 0, 0, 0]
            for sy in (0.25, 0.75):
                for sx in (0.25, 0.75):
                    dx, dy = x + sx - cx, y + sy - cy
                    r = math.hypot(dx, dy)
                    if round_mask and r > min(w, h) / 2:
                        continue
                    col = board_color(r, math.atan2(dy, dx), board_radius) or BG
                    for i in range(3):
                        acc[i] += col[i]
                    acc[3] += 255
            n = max(1, acc[3] // 255)
            row += bytes([acc[0] // n, acc[1] // n, acc[2] // n, acc[3] // 4])
        rows.append(bytes(row))

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(b"".join(rows), 9)) + chunk(b"IEND", b""))


def png_size(path):
    with open(path, "rb") as f:
        head = f.read(24)
    return struct.unpack(">II", head[16:24])


def write(path, data):
    with open(path, "wb") as f:
        f.write(data)
    print("wrote", os.path.relpath(path, RES))


if __name__ == "__main__":
    if not os.path.isdir(RES):
        raise SystemExit("android/ not found: run `npx cap add android` first")
    for name, k in DENSITIES.items():
        d = os.path.join(RES, f"mipmap-{name}")
        s = round(48 * k)
        write(os.path.join(d, "ic_launcher.png"), png(s, s, s / 2 * 0.84))
        write(os.path.join(d, "ic_launcher_round.png"), png(s, s, s / 2 * 0.84, round_mask=True))
        f = round(108 * k)
        write(os.path.join(d, "ic_launcher_foreground.png"), png(f, f, f / 2 * 0.56))
    for folder in os.listdir(RES):
        p = os.path.join(RES, folder, "splash.png")
        if folder.startswith("drawable") and os.path.exists(p):
            w, h = png_size(p)
            write(p, png(w, h, min(w, h) * 0.22))
    bg = os.path.join(RES, "values", "ic_launcher_background.xml")
    with open(bg, encoding="utf-8") as fh:
        xml = fh.read()
    with open(bg, "w", encoding="utf-8") as fh:
        fh.write(re.sub(r"#[0-9A-Fa-f]{6}", "#0D0F0E", xml))
    print("background colour set to #0D0F0E")
