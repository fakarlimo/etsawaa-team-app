"""Launcher icon and splash files from the Hug logo (scripts/brand/hug-logo-master.png).

To change the icon background: edit BACKGROUND, run `python scripts/make-icons.py`, then make a new build
(icons and the splash are native: an over-the-air update cannot change them).
"""
import json
import math
import re
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.spatial import ConvexHull

BACKGROUND = '#FFFFFF'  # colour behind the logo on the launcher icon

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / 'assets'
SIZE = 1024
SAFE = 66 / 108  # Android adaptive icon: only this circle is never cut by the phone's icon shape

logo = Image.open(ROOT / 'scripts/brand/hug-logo-master.png').convert('RGBA')
logo = logo.crop(logo.getchannel('A').getbbox())


def circle(img):
    """Centre and radius of (almost) the smallest circle around everything visible."""
    ys, xs = np.nonzero(np.array(img.getchannel('A')) > 16)
    pts = np.column_stack([xs, ys]).astype(float)
    pts = pts[ConvexHull(pts).vertices]
    c = pts.mean(axis=0)
    for i in range(1, 4000):
        far = pts[np.argmax(((pts - c) ** 2).sum(axis=1))]
        c += (far - c) / (i + 1)
    return c, math.sqrt(((pts - c) ** 2).sum(axis=1).max())


def place(img, diameter, background=(0, 0, 0, 0)):
    """The logo on a square, its surrounding circle centred and `diameter` (0-1) of the square wide."""
    (cx, cy), r = circle(logo)
    k = SIZE * diameter / (2 * r)
    small = img.resize((round(img.width * k), round(img.height * k)), Image.LANCZOS)
    out = Image.new('RGBA', (SIZE, SIZE), background)
    out.alpha_composite(small, (round(SIZE / 2 - cx * k), round(SIZE / 2 - cy * k)))
    return out


def one_colour():
    """Themed icon: a single colour shape, so the white letters and arms are cut out to keep HUG readable."""
    a = np.array(logo).astype(float)
    low, high = a[..., :3].min(axis=2), a[..., :3].max(axis=2)
    white = (low > 150) & (high - low < 60) & (a[..., 3] > 128)
    labels, n = ndimage.label(ndimage.binary_opening(white, iterations=2))
    sizes = ndimage.sum(white, labels, range(1, n + 1))
    keep = np.isin(labels, [i + 1 for i, s in enumerate(sizes) if s > 9000])  # letters and arms, not shine spots
    keep = ndimage.binary_dilation(keep, iterations=2)
    cut = ndimage.gaussian_filter(keep.astype(float), 1)
    out = np.zeros_like(a)
    out[..., :3] = 255
    out[..., 3] = a[..., 3] * (1 - cut)
    return Image.fromarray(out.astype('uint8'), 'RGBA')


solid = tuple(int(BACKGROUND[i:i + 2], 16) for i in (1, 3, 5)) + (255,)
place(logo, 0.94, solid).convert('RGB').save(ASSETS / 'icon.png', optimize=True)
Image.new('RGBA', (SIZE, SIZE), solid).save(ASSETS / 'android-icon-background.png', optimize=True)
place(logo, SAFE).save(ASSETS / 'android-icon-foreground.png', optimize=True)
place(one_colour(), SAFE).save(ASSETS / 'android-icon-monochrome.png', optimize=True)
# Android 12+ shows the splash inside a 192dp circle; the image is drawn 200dp wide (app.json imageWidth).
place(logo, 0.93).save(ASSETS / 'splash-logo.png', optimize=True)

app = ROOT / 'app.json'
text = app.read_text(encoding='utf-8')
text = re.sub(r'("adaptiveIcon": \{\s*"backgroundColor": ")[^"]+', lambda m: m.group(1) + BACKGROUND, text)
json.loads(text)
app.write_text(text, encoding='utf-8', newline='\n')
