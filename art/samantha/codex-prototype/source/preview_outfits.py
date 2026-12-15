from pathlib import Path
import numpy as np,trimesh
from PIL import Image,ImageDraw
# reuse rasterizer only, not original top-level render
R=Path(__file__).resolve().parent
exec((R/'preview_samantha.py').read_text().split('s=trimesh.load')[0])
base=trimesh.load(R/'Samantha_Prototype.glb',force='scene',process=False)
D=R/'Samantha_Assets'; paths=sorted((D/'outfits').glob('*.glb')); w=260;h=500
sheet=Image.new('RGB',(w*len(paths),2*h+28),'white'); dr=ImageDraw.Draw(sheet)
for i,path in enumerate(paths):
 s=trimesh.load(path,force='scene',process=False); dr.text((i*w+10,6),path.stem.replace('_',' '),fill='black')
 for j,angle in enumerate([0,45]):
  a=np.deg2rad(angle);o=np.full((h,w,3),248,np.uint8);d=np.full((h,w),-1e9)
  for m in list(base.geometry.values())+list(s.geometry.values()):
   v=m.vertices[m.faces].reshape(-1,3);uv=m.visual.uv[m.faces].reshape(-1,2);x=v[:,0]*np.cos(a)-v[:,2]*np.sin(a);z=v[:,0]*np.sin(a)+v[:,2]*np.cos(a);p=np.c_[w/2+x*280,h/2-(v[:,1]-.84)*280,z];tex=np.asarray(m.visual.material.baseColorTexture.convert('RGB'));draw(p,uv,tex,o,d)
  sheet.paste(Image.fromarray(o),(i*w,28+j*h))
sheet.save(D/'Samantha_outfit_preview.jpg',quality=95)
