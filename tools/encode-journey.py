#!/usr/bin/env python3
"""Encode the home page's scroll journey from PNG frame sequences.

Usage:
  python3 tools/encode-journey.py SEQ_DIR_1 SEQ_DIR_2 SEQ_DIR_3 [...]
  python3 tools/encode-journey.py --mobile SEQ_DIR --cuts 72,264

The first form encodes landscape clips, given in flight order, for every screen:
apps/web/public/journey/{d,m}/<chapter>/NNN.webp (d = desktop and tablets, m = phones).
The second form replaces only the phone film (m) with one portrait clip, split into chapters
at the given frame numbers, so each chapter gets its own caption; the desktop film stays.
Phones and tablets held upright (portrait) get the m film; everything else gets d.
To extract PNG frames from a video: ffmpeg -i film.mp4 -start_number 0 DIR/%03d.png

Both forms write apps/web/src/lib/journey-manifest.json. Needs Pillow (pip install pillow).
The site has three captions (journey.c1..c3, and journey.m1t/m2t for the phone film, in
apps/web/src/lib/i18n.ts): change apps/web/src/components/Journey.astro if you change the number
of chapters.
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


# Phone film from one portrait clip: (max width, keep every Nth frame, WebP quality)
MOBILE = (480, 2, 55)


def main_mobile(src, cuts):
    frames = sorted(glob.glob(os.path.join(src, '*.png')))
    if not frames:
        sys.exit(f'No PNG frames in {src}')
    bounds = [0] + sorted(int(c) for c in cuts.split(',') if c.strip()) + [len(frames)]
    width, step, quality = MOBILE
    out_root = os.path.join(OUT, 'm')
    shutil.rmtree(out_root, ignore_errors=True)
    jobs, counts = [], []
    for ch, (a, b) in enumerate(zip(bounds, bounds[1:]), 1):
        part = frames[a:b]
        keep = part[::step]
        if keep[-1] != part[-1]:
            keep.append(part[-1])
        out = os.path.join(out_root, str(ch))
        os.makedirs(out, exist_ok=True)
        w = min(width, Image.open(part[0]).width)  # never upscale
        jobs += [(f, os.path.join(out, f'{i:03d}.webp'), w, quality) for i, f in enumerate(keep)]
        counts.append(len(keep))
    with ProcessPoolExecutor() as ex:
        sizes = list(ex.map(encode, jobs, chunksize=8))
    with open(MANIFEST) as f:
        manifest = json.load(f)
    manifest['m'] = {'width': sizes[0][0], 'height': sizes[0][1], 'frames': counts}
    with open(MANIFEST, 'w') as f:
        json.dump(manifest, f, indent=2)
        f.write('\n')
    print(json.dumps(manifest))


if __name__ == '__main__':
    args = sys.argv[1:]
    if args[:1] == ['--mobile']:
        if len(args) != 4 or args[2] != '--cuts':
            sys.exit(__doc__)
        main_mobile(args[1], args[3])
    else:
        main(args)
