# Flow: Prepare tileable surface maps for the character materials.
# Works with: the character specification and surface library.
# char-rig/textures.py - the rig's surface library: painted tileable surfaces (feathers, fur, leather, cloth, skin)
# made seamless, with a bump (normal) map, for the `tex` material preset in rig.py.
#
#   python3 textures.py --src DIR           every surface whose picture is in DIR and not yet made
#   python3 textures.py --src DIR --force   all again        python3 textures.py --src DIR leather-tan   only these
#
# A picture is a painted close-up of the surface, square, any size, made by the project's own image tool and kept out
# of the kit (it is only the source): DIR/<name>.png. DIR may also come from CHAR_RIG_SRC. Out: textures/<name>.webp
# (1024, seamless) and textures/<name>-n.webp (512).
# Needs Pillow and numpy.
import os, sys
import numpy as np
from PIL import Image, ImageFilter

# Directory of this module for resolving adjacent files.
HERE = os.path.dirname(os.path.abspath(__file__))
# Destination for the generated surface maps.
OUT = os.path.join(HERE, 'textures')
# Source images supplied to the texture builder.
SRC = sys.argv[sys.argv.index('--src') + 1] if '--src' in sys.argv else os.environ.get('CHAR_RIG_SRC', '')
# surface -> bump strength for its normal map
# surface -> local contrast boost (white-on-white feathers need their shading drawn out to read at a few metres)
CONTRAST = {'feather-white': 2.6, 'feather-wing-white': 2.2, 'feather-black-gold': 1.4}
BUMP = {'feather-white': 2.5, 'feather-wing-white': 3.0, 'feather-black-gold': 2.5, 'leather-tan': 1.5, 'ticking': 0.8,
        'beak-orange': 1.0, 'velvet-plum': 1.0, 'satin-black': 0.6}

# Blend opposite edges for continuous texture tiling.
def seamless(a):
    h, w = a.shape[:2]
    sh = np.roll(np.roll(a, h // 2, 0), w // 2, 1)
    y = np.abs(np.linspace(-1, 1, h))[:, None]; x = np.abs(np.linspace(-1, 1, w))[None, :]
    m = np.clip(np.maximum(x, y) * 1.6 - 0.6, 0, 1)[..., None]
    return a * (1 - m) + sh * m

# Derive surface normals from the height samples.
def normal(a, strength):
    g = a.mean(2) / 255.0
    gx = (np.roll(g, -1, 1) - np.roll(g, 1, 1)) * strength; gy = (np.roll(g, -1, 0) - np.roll(g, 1, 0)) * strength
    n = np.dstack([-gx, gy, np.ones_like(g)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    return ((n * 0.5 + 0.5) * 255).astype(np.uint8)

# Produce the requested texture maps from source data.
def make(name):
    im = Image.open(os.path.join(SRC, name + '.png')).convert('RGB').resize((1024, 1024), Image.LANCZOS)
    s = seamless(np.asarray(im).astype(np.float32))
    k = CONTRAST.get(name, 1.0)
    if k != 1.0:
        blur = np.asarray(Image.fromarray(s.astype(np.uint8)).filter(ImageFilter.GaussianBlur(18))).astype(np.float32)
        s = blur + (s - blur) * k
    s = np.clip(s, 0, 255).astype(np.uint8)
    Image.fromarray(s).save(os.path.join(OUT, name + '.webp'), quality=82)
    soft = np.asarray(Image.fromarray(s).filter(ImageFilter.GaussianBlur(1.2))).astype(np.float32)
    Image.fromarray(normal(soft, BUMP.get(name, 1.5))).resize((512, 512), Image.LANCZOS).save(os.path.join(OUT, name + '-n.webp'), quality=84)

if __name__ == '__main__':
    force = '--force' in sys.argv; only = [a for a in sys.argv[1:] if not a.startswith('--') and a != SRC]
    if not os.path.isdir(SRC): sys.exit('textures.py: name the folder of source pictures with --src DIR (or CHAR_RIG_SRC)')
    os.makedirs(OUT, exist_ok=True)
    for f in sorted(os.listdir(SRC)):
        name = f[:-4]
        if not f.endswith('.png') or (only and name not in only): continue
        if os.path.exists(os.path.join(OUT, name + '.webp')) and not force: continue
        make(name); print('made', name)
