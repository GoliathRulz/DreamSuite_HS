"""Stage original experimental scripts and regenerate assets; not production reconstruction."""
import argparse, json, shutil, struct, subprocess, sys
from pathlib import Path
S=Path(__file__).resolve().parent
p=argparse.ArgumentParser(); p.add_argument('--output',required=True,type=Path); a=p.parse_args(); out=a.output.resolve()
if out.exists(): raise SystemExit('Choose a new output directory to avoid overwriting assets.')
out.mkdir(parents=True); work=out/'work'; work.mkdir(); chars=out/'characters'; chars.mkdir(); tex=out/'textures'; tex.mkdir(); val=out/'validation'; val.mkdir()
def run(w, script):
    with (w/(Path(script).stem+'.log')).open('w') as log:
        subprocess.run([sys.executable,str(w/script)],cwd=w,stdout=log,stderr=subprocess.STDOUT,check=True)
def stage(w,src):
    w.mkdir();
    for f in (S/'references').glob('IMG_*.png'): shutil.copy2(f,w/f.name)
    for name in ('build_samantha.py','texture_samantha.py'): shutil.copy2(src/name,w/name)
    run(w,'build_samantha.py');run(w,'texture_samantha.py')
def extract(glb,d):
    d.mkdir(exist_ok=True); raw=glb.read_bytes(); n=struct.unpack_from('<I',raw,12)[0]; t=json.loads(raw[20:20+n]); data=raw[28+n:]
    for i,im in enumerate(t['images']):
        b=t['bufferViews'][im['bufferView']]; off=b.get('byteOffset',0); (d/f'Samantha_{["body_swimsuit","hair"][i]}_basecolor.png').write_bytes(data[off:off+b['byteLength']])
base=work/'Intermediate';stage(base,S)
for script in ('build_outfits.py','optimize_outfits.py'): shutil.copy2(S/script,base/script);run(base,script)
for item in (base/'Samantha_Assets').iterdir():
    if item.is_dir(): shutil.copytree(item,out/item.name,dirs_exist_ok=True)
    else: shutil.copy2(item,out/item.name)
for tier in ('High','PC','Phone','Wardrobe_PC','Wardrobe_Phone'):
    w=work/tier;stage(w,S/'lods'/tier); name=f'Samantha_{tier}.glb'; glb=w/name;shutil.copy2(glb,chars/name);shutil.copy2(w/'Samantha_validation.json',val/(tier+'.json'));extract(glb,tex/tier)
print('Rebuilt experimental files in',out)
