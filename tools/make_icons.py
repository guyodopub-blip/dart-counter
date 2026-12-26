"""Generate the PNG app icons (192, 512, maskable 512) without any dependency.

Usage:  python tools/make_icons.py
Draws a dartboard pixel by pixel (polar coordinates) with 2x2 supersampling and writes PNGs.
"""
import math
import os
import struct
import zlib

BG = (13, 15, 14)
RED = (215, 38, 61)
GREEN = (31, 157, 85)
CREAM = (241, 234, 214)
BLACK = (17, 17, 17)
OUT = os.path.join(os.path.dirname(__file__), "..", "public", "icons")


def board_color(r, angle, scale):
    """r normalised so that 1.0 = outer edge of the double ring (board radius = `scale`)."""
    r /= scale
    seg = int(((angle + math.pi / 20) % (2 * math.pi)) / (2 * math.pi / 20)) % 2
    if r > 1.12:
        return None                      # outside: background
    if r > 1.0:
        return BLACK                     # number ring
    if r < 0.06:
        return RED                       # bullseye
    if r < 0.14:
        return GREEN                     # outer bull
    if 0.94 < r <= 1.0 or 0.56 < r <= 0.62:
        return RED if seg else GREEN     # doubles / trebles
    return BLACK if seg else CREAM


def render(size, scale_ratio):
    rows = []
    c = size / 2
    scale = size / 2 * scale_ratio
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            acc = [0, 0, 0]
            for sy in (0.25, 0.75):
                for sx in (0.25, 0.75):
                    dx, dy = x + sx - c, y + sy - c
                    col = board_color(math.hypot(dx, dy), math.atan2(dy, dx), scale) or BG
                    for i in range(3):
                        acc[i] += col[i]
            row += bytes([acc[0] // 4, acc[1] // 4, acc[2] // 4, 255])
        rows.append(bytes(row))
    raw = b"".join(rows)

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    return (b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9))
            + chunk(b"IEND", b""))


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for name, size, ratio in (("icon-192.png", 192, 0.84), ("icon-512.png", 512, 0.84), ("icon-maskable-512.png", 512, 0.66)):
        with open(os.path.join(OUT, name), "wb") as f:
            f.write(render(size, ratio))
        print("wrote", name)
