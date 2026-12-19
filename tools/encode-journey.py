#!/usr/bin/env python3
"""Encode the home page's scroll journey from PNG frame sequences.

Usage:
  python3 tools/encode-journey.py SEQ_DIR_1 SEQ_DIR_2 SEQ_DIR_3 [...]

Each SEQ_DIR holds one clip as numbered PNG frames (e.g. ezgif-frame-001.png ...), given in
flight order. Writes apps/web/public/journey/{d,m}/<chapter>/NNN.webp and
apps/web/src/lib/journey-manifest.json. Needs Pillow (pip install pillow).
The site has three captions (journey.c1..c3 in apps/web/src/lib/i18n.ts): add or remove
captions in apps/web/src/components/Journey.astro if you change the number of clips.
"""
import glob, json, os, shutil, sys
from concurrent.futures import ProcessPoolExecutor
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'apps/web/public/journey')
MANIFEST = os.path.join(ROOT, 'apps/web/src/lib/journey-manifest.json')
# name: (width, keep every Nth frame, WebP quality). d = desktop and tablets, m = phones.
SIZES = {'d': (848, 2, 60), 'm': (640, 3, 55)}


def encode(job):
    src, dst, width, quality = job
    im = Image.open(src).convert('RGB')
    if im.width != width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.save(dst, 'WEBP', quality=quality, method=6)
    return im.size


def main(dirs):
    if not dirs:
        sys.exit(__doc__)
    clips = [sorted(glob.glob(os.path.join(d, '*.png'))) for d in dirs]
    for d, fs in zip(dirs, clips):
        if not fs:
            sys.exit(f'No PNG frames in {d}')
    shutil.rmtree(OUT, ignore_errors=True)
    jobs, manifest = [], {}
    for name, (width, step, quality) in SIZES.items():
        counts = []
        for ch, frames in enumerate(clips, 1):
            keep = frames[::step]
            if keep[-1] != frames[-1]:
                keep.append(frames[-1])  # always end on the clip's last frame
            out = os.path.join(OUT, name, str(ch))
            os.makedirs(out, exist_ok=True)
            jobs += [(f, os.path.join(out, f'{i:03d}.webp'), width, quality) for i, f in enumerate(keep)]
            counts.append(len(keep))
        manifest[name] = {'frames': counts}
    with ProcessPoolExecutor() as ex:
        sizes = list(ex.map(encode, jobs, chunksize=8))
    i = 0
    for name in SIZES:
        manifest[name] = {'width': sizes[i][0], 'height': sizes[i][1], **manifest[name]}
        i += sum(manifest[name]['frames'])
    with open(MANIFEST, 'w') as f:
        json.dump(manifest, f, indent=2)
        f.write('\n')
    print(json.dumps(manifest))


if __name__ == '__main__':
    main(sys.argv[1:])
