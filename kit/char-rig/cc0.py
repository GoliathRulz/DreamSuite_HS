# Flow: Fetch texture assets and save their source information beside the images.
# Works with: the character specification and surface library.
# char-rig/cc0.py - brings a scanned surface from a CC0 library into the rig's surface library, with its record.
#
#   python3 cc0.py polyhaven <asset id> <name> [--res 2k]   e.g. python3 cc0.py polyhaven brown_leather leather-brown
#   python3 cc0.py list                                      every surface in textures/ and where it came from
#
# Poly Haven (polyhaven.com/license) and ambientCG (docs.ambientcg.com/license) give their assets under CC0: free for
# any use, a sold game included, with no credit required. Only a library whose licence says so goes here. Writes
# textures/<name>.webp (colour, 1024), textures/<name>-n.webp (its own OpenGL normal map, 1024) and a line in
# textures/SOURCES.json: the library, the asset, its page, its licence, its real size in metres (the `tile` a spec
# should use) and the date. A painted surface (textures.py) is recorded there too, as made by the project.
# Needs Pillow and network access to api.polyhaven.com and dl.polyhaven.org.
import json, os, sys, datetime, urllib.request, io
from PIL import Image

# Directory of this module for resolving adjacent files.
HERE = os.path.dirname(os.path.abspath(__file__))
# Texture directory and its attribution ledger.
OUT = os.path.join(HERE, 'textures'); REC = os.path.join(OUT, 'SOURCES.json')

# Fetch the requested public domain asset.
def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'char-rig/1.0'})
    with urllib.request.urlopen(req, timeout=60) as r: return r.read()

# Record attribution and source details for an asset.
def record():
    return json.load(open(REC)) if os.path.exists(REC) else {}

# Save the retrieved texture and its metadata.
def save(rec):
    with open(REC, 'w') as f: json.dump(dict(sorted(rec.items())), f, indent=1); f.write('\n')

# Resolve the requested material from the texture catalog.
def polyhaven(asset, name, res='2k'):
    files = json.loads(get(f'https://api.polyhaven.com/files/{asset}'))
    info = json.loads(get(f'https://api.polyhaven.com/info/{asset}'))
    maps = {}
    for key, out in (('Diffuse', ''), ('nor_gl', '-n')):
        url = files[key][res]['jpg']['url']
        im = Image.open(io.BytesIO(get(url))).convert('RGB').resize((1024, 1024), Image.LANCZOS)
        im.save(os.path.join(OUT, name + out + '.webp'), quality=88); maps[key] = url
    mm = info.get('dimensions') or [1000, 1000]
    rec = record()
    rec[name] = {'library': 'Poly Haven', 'asset': asset, 'page': f'https://polyhaven.com/a/{asset}', 'licence': 'CC0',
                 'size_m': round(mm[0] / 1000, 3), 'files': maps, 'date': datetime.date.today().isoformat()}
    save(rec); print('made', name, 'from', asset, '(CC0),', rec[name]['size_m'], 'm across')

if __name__ == '__main__':
    a = sys.argv[1:]
    if a and a[0] == 'polyhaven' and len(a) >= 3:
        polyhaven(a[1], a[2], a[a.index('--res') + 1] if '--res' in a else '2k')
    elif a and a[0] == 'list':
        rec = record()
        for f in sorted(os.listdir(OUT)):
            if f.endswith('.webp') and not f.endswith('-n.webp'):
                n = f[:-5]; r = rec.get(n)
                print(n.ljust(22), (r['library'] + ' ' + r.get('asset', '') + ' ' + r['licence']) if r else 'NO RECORD')
    else:
        sys.exit(__doc__ if __doc__ else 'see the head of cc0.py')
