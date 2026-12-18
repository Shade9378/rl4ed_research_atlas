import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates

rng = np.random.default_rng(77)
v, u = np.mgrid[0 : np.pi : 1024j, 0 : 2 * np.pi : 2048j].astype("f")
p = np.array([np.sin(v) * np.cos(u), np.cos(v), np.sin(v) * np.sin(u)])
field = rng.normal(size=(100, 100, 100)).astype("f")


def fb(p, start=2, n=9, g=0.59):
    return sum(
        g**i * map_coordinates(field, p * start * 2**i, order=1, mode="grid-wrap")
        for i in range(n)
    )


def unit(x):
    return np.clip(0.47 + 0.22 * x, 0, 1)


w = fb(p)
q = p + 0.125 * w
f = fb(q, 3)
rock = fb(p, 15, 7, 0.76)
for i in range(4):
    if i == 0:
        h = unit(f + 0.47 * rock)
        a = 0.28 + 0.7 * h - 0.14 * abs(np.sin(12 * f))
    if i == 1:
        h = unit(w + 0.34 * f + 0.19 * rock)
        a = np.where(h < 0.55, 0.15 + h * 0.25, 0.52 + h * 0.24 + 0.1 * rock)
        a = np.maximum(a, np.clip((f + 0.37 * rock - 0.1) * 0.62, 0, 1))
        h = np.maximum(h, 0.55)
    if i == 2:
        y = p[1] + 0.019 * w + 0.012 * f + 0.003 * rock
        h = unit(
            np.sin(y * 21)
            + 0.6 * np.sin(46 * y)
            + 0.7 * np.cos(85 * y)
            + 0.45 * f
            + 0.18 * rock
        )
        a = 0.25 + 0.75 * h
    if i == 3:
        h = unit(rock * 0.45 + w * 0.4 + f)
        a = 0.28 + 0.48 * h + 0.23 * np.exp(-abs(f * 7)) + 0.09 * rock
    Image.fromarray((np.clip(a, 0, 1) * 255).astype("uint8")).save(
        f"public/t{i}.webp", quality=93
    )
    dy, dx = np.gradient(h)
    norm = np.stack([-dx * 6, dy * 6, np.ones_like(h)], axis=-1)
    norm /= np.linalg.norm(norm, axis=2, keepdims=True)
    Image.fromarray((127.5 + 127 * norm).astype("uint8")).save(
        f"public/n{i}.webp", quality=87
    )
