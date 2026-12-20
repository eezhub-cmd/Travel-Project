#!/usr/bin/env python3
"""Build the home page space scene's maps (apps/web/public/space/v1/) from full-size sources.

Usage:
  python3 tools/make-space-assets.py DAY.jpg NIGHT.jpg CLOUDS.jpg

Sources used (equirectangular, longitude 0 in the middle):
  Earth day, night lights, clouds: Solar System Scope 8K maps, based on NASA imagery
    https://www.solarsystemscope.com/textures/  (licence CC BY 4.0: credit "Solar System Scope")

Writes several sizes of each, so every screen downloads only the detail it can show
(apps/web/src/scripts/space-scene.ts picks them). Needs Pillow.
"""
import os, sys
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'apps/web/public/space/v1')

# name: (source index, mode, [(width, quality), ...])
MAPS = {
    'earth-day': (0, 'RGB', [(2048, 86), (4096, 84), (8192, 80)]),
    'earth-night': (1, 'L', [(2048, 82), (4096, 80)]),
    'earth-clouds': (2, 'L', [(2048, 82), (4096, 80)]),
}


def main(sources):
    if len(sources) != 3:
        sys.exit(__doc__)
    os.makedirs(OUT, exist_ok=True)
    for name, (i, mode, sizes) in MAPS.items():
        src = Image.open(sources[i])
        src = src.convert('RGB').convert(mode) if mode == 'L' else src.convert(mode)
        for width, quality in sizes:
            im = src if src.width == width else src.resize((width, width // 2), Image.LANCZOS)
            if mode == 'L':
                im = im.convert('RGB')  # stored as RGB WebP; the page reads one channel
            path = os.path.join(OUT, f'{name}-{width // 1024}k.webp')
            im.save(path, 'WEBP', quality=quality, method=6)
            print(f'{path}: {os.path.getsize(path) / 1e6:.2f} MB')


if __name__ == '__main__':
    main(sys.argv[1:])
