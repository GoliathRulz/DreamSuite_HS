from pathlib import Path
import numpy as np, trimesh
from PIL import Image,ImageDraw
from numba import njit
R=Path(__file__).resolve().parent
@njit
def draw(p,uv,tex,out,depth):
 h,w=depth.shape;th,tw=tex.shape[:2]
 for i in range(0,len(p),3):
  a,b,c=p[i],p[i+1],p[i+2];den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1])
  if abs(den)<1e-8:continue
  for y in range(max(0,int(np.floor(min(a[1],b[1],c[1])))),min(h,int(np.ceil(max(a[1],b[1],c[1])))+1)):
   for x in range(max(0,int(np.floor(min(a[0],b[0],c[0])))),min(w,int(np.ceil(max(a[0],b[0],c[0])))+1)):
    u=((b[1]-c[1])*(x+.5-c[0])+(c[0]-b[0])*(y+.5-c[1]))/den;v=((c[1]-a[1])*(x+.5-c[0])+(a[0]-c[0])*(y+.5-c[1]))/den;q=1-u-v
    if min(u,v,q)<-1e-6:continue
    z=u*a[2]+v*b[2]+q*c[2]
    if z<=depth[y,x]:continue
    depth[y,x]=z;t=uv[i]*u+uv[i+1]*v+uv[i+2]*q;tx=max(0,min(tw-1,int(t[0]*tw)));ty=max(0,min(th-1,int((1-t[1])*th)));out[y,x]=tex[ty,tx,:3]
s=trimesh.load(R/'Samantha_Prototype.glb',force='scene',process=False)
def render(angle,w,h,scale,center):
 a=np.deg2rad(angle);o=np.full((h,w,3),248,np.uint8);d=np.full((h,w),-1e9)
 for m in s.geometry.values():
  v=m.vertices[m.faces].reshape(-1,3);uv=m.visual.uv[m.faces].reshape(-1,2);x=v[:,0]*np.cos(a)-v[:,2]*np.sin(a);z=v[:,0]*np.sin(a)+v[:,2]*np.cos(a);p=np.c_[w/2+x*scale,h/2-(v[:,1]-center)*scale,z];tex=np.asarray(m.visual.material.baseColorTexture.convert('RGB'));draw(p,uv,tex,o,d)
 return Image.fromarray(o)
angles=[0,45,90,135,180,225,315];w=300;h=670;sheet=Image.new('RGB',(w*len(angles),h+25),'white');dr=ImageDraw.Draw(sheet)
for i,a in enumerate(angles):sheet.paste(render(a,w,h,375,.84),(i*w,25));dr.text((i*w+10,5),f'{a} deg',fill='black')
sheet.save(R/'Samantha_turnaround_preview.jpg',quality=95)
ref=Image.open(R/'IMG_2893.png').convert('RGBA').crop((145,0,375,240));bg=Image.new('RGBA',ref.size,(248,248,248,255));bg.alpha_composite(ref);ref=bg.convert('RGB').resize((460,480));face=render(0,460,480,1420,1.52);out=Image.new('RGB',(920,510),'white');out.paste(ref,(0,30));out.paste(face,(460,30));dr=ImageDraw.Draw(out);dr.text((8,8),'REFERENCE (cropped)',fill='black');dr.text((468,8),'GLB PROTOTYPE (unlit orthographic)',fill='black');out.save(R/'Samantha_face_check.jpg',quality=96)
