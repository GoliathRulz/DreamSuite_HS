from pathlib import Path
import numpy as np, trimesh, json, struct, math
from PIL import Image
R=Path(__file__).resolve().parent; O=R/'Samantha_Assets'; T=O/'textures'; D=O/'outfits'; T.mkdir(parents=True,exist_ok=True); D.mkdir(exist_ok=True)
G=np.load(R/'samantha_geom.npz'); V=G['0v']; F=G['0f']; N=G['0n']; top=max(G['0v'][:,1].max(),G['1v'][:,1].max()); bottom=min(G['0v'][:,1].min(),G['1v'][:,1].min()); scale=1.68/(top-bottom)
x,y,s=V.T; ax=np.abs(x-262); rng=np.random.default_rng(175)
# Extract exact original embedded images from GLB binary chunk.
raw=(R/'Samantha_Prototype.glb').read_bytes(); jl=struct.unpack_from('<I',raw,12)[0]; tree=json.loads(raw[20:20+jl]); blob=raw[28+jl:];
for i,im in enumerate(tree['images']):
 b=tree['bufferViews'][im['bufferView']]; (T/f'Samantha_{["body_swimsuit","hair"][i]}_basecolor.png').write_bytes(blob[b.get('byteOffset',0):b.get('byteOffset',0)+b['byteLength']])
# Generated fabric swatches. UVs in each garment are projected in common body space.
materials={}
def fabric(name,col,kind='woven',rough=.85,metal=0):
 if name in materials:return materials[name]
 h=w=1024; yy,xx=np.indices((h,w)); noise=rng.normal(0,1.5,(h,w));
 if kind=='denim': wave=3*np.sin((xx+2*yy)*np.pi/3)+2*np.cos(xx*np.pi/2)+2*np.sin(yy*np.pi/2)
 elif kind=='satin':wave=2*np.sin(xx*.045)+1.5*np.sin(yy*.06)
 elif kind=='tech':wave=2*np.sin(xx*np.pi/5)*np.cos(yy*np.pi/5)+1.2*np.sin((xx+yy)*np.pi/2)
 elif kind=='leather':wave=2*np.sin(xx*.23)*np.sin(yy*.31)
 else:wave=2*np.sin(xx*np.pi/2)+2*np.sin(yy*np.pi/2)
 arr=np.clip(np.array(col)[None,None,:]+(noise+wave)[:,:,None],0,255).astype('uint8'); im=Image.fromarray(arr); im.save(T/(name+'_basecolor.png')); m=trimesh.visual.material.PBRMaterial(name=name,baseColorTexture=im,baseColorFactor=[255]*4,roughnessFactor=rough,metallicFactor=metal,doubleSided=True);materials[name]=m;return m
for a in [('ivory_cotton',(232,224,210),'woven',.9),('indigo_denim',(49,75,110),'denim',.92),('denim_stitch',(177,139,87),'woven',.9),('plum_sport',(85,47,106),'tech',.8),('mint_sport',(107,206,181),'tech',.76),('charcoal_sport',(42,46,61),'tech',.85),('forest_canvas',(65,91,67),'woven',.95),('sand_canvas',(151,124,88),'woven',.93),('brown_leather',(75,46,35),'leather',.72),('midnight_satin',(39,50,91),'satin',.45),('silver_satin',(176,186,204),'satin',.45),('graphite_tech',(38,43,58),'tech',.62),('violet_tech',(105,69,158),'tech',.64),('cyan_tech',(65,197,211),'tech',.55)]:fabric(*a)
def to_world(p):return np.c_[(p[:,0]-262)*scale,(top-p[:,1])*scale,(140-p[:,2])*scale]
def make(p,f,n,mat):
 # use front/back x-y projection, separate geometry from body, standard PBR.
 uv=np.c_[np.clip(p[:,0]/524,0,1),np.clip(1-p[:,1]/1200,0,1)]
 kw={} if n is None else {'vertex_normals':n}
 return trimesh.Trimesh(vertices=to_world(p),faces=np.asarray(f),visual=trimesh.visual.texture.TextureVisuals(uv=uv,material=materials[mat]),process=False,**kw)
def shell(field,offset,mat):
 # Sutherland-Hodgman clipping of each body triangle against interpolated signed field.
 points=[];norms=[];faces=[]; idx={}
 def get(i,j=None):
  key=(i,i) if j is None else tuple(sorted((i,j)))
  if key in idx:return idx[key]
  if j is None:p=V[i];n=N[i]
  else:
   t=field[i]/(field[i]-field[j]);p=V[i]+t*(V[j]-V[i]);n=N[i]+t*(N[j]-N[i]);n=n/max(np.linalg.norm(n),1e-10)
  # normals are Y-up/+Z front; convert offset to image coordinates
  p=p+offset*n*np.array([1,-1,-1]); idx[key]=len(points);points.append(p);norms.append(n);return idx[key]
 for a,b,c in F[np.any(field[F]>=0,axis=1)]:
  poly=[]
  for i,j in [(a,b),(b,c),(c,a)]:
   if field[i]>=0:poly.append(get(i))
   if (field[i]>=0)!=(field[j]>=0):poly.append(get(i,j))
  for j in range(1,len(poly)-1):faces.append([poly[0],poly[j],poly[j+1]])
 return make(np.asarray(points),np.asarray(faces),np.asarray(norms),mat)
# torso field blends outer-sleeve extent into armpit separation. Neck opening curves around neck.
def torso(end,sleeve,neck=237):
 limit=np.interp(y,[200,240,275,310,350,380,420,450,480,520,560,620],[130,146,121,106,99,94,88,83,94,113,126,135]); neckcut=y-(neck-19*np.clip(ax/65,0,1)); sleevefield=np.minimum(sleeve-y,ax-68); return np.minimum.reduce([neckcut,end-y,np.maximum(limit-ax,sleevefield)])
def pants(start,end):return np.minimum.reduce([y-start,end-y, np.interp(y,[400,480,550,650,750,1100,1200],[92,111,133,151,170,155,180])-ax])
def band(start,end):return np.minimum(torso(end,0,210),y-start)
def ring_skirt(rows,mat,pleat=0):
 # rows: image y, x radius, front/back depth center and radius. Open hem; outward winding checked.
 P=[]; Q=[]; n=96
 for yi,rx,cs,rs in rows:
  for i in range(n):
   a=2*np.pi*i/n; f=1+pleat*np.cos(12*a)*max(0,(yi-480)/330);P.append([262+rx*np.cos(a)*f,yi,cs+rs*np.sin(a)*f])
 for j in range(len(rows)-1):
  for i in range(n):
   a=j*n+i;b=j*n+(i+1)%n;c=b+n;d=a+n;Q.extend([[a,d,b],[b,d,c]])
 m=make(np.asarray(P),np.asarray(Q),None,mat); v=m.vertices; tri=v[m.faces]; fn=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]); ctr=tri.mean(1); radial=ctr.copy();radial[:,1]=0;radial[:,2]-=(140-122)*scale
 if (fn*radial).sum()<0:m.invert()
 return m
# Each piece is a separate named node in a clothing-only GLB. No character duplicated.
outfits={
 '01_Casual': [('Crew_Tee',shell(torso(521,340,225),7,'ivory_cotton')),('Denim_Jeans',shell(pants(473,1130),5,'indigo_denim')),('Jeans_Waistband',ring_skirt([(520,119,120,83),(535,126,122,86)],'denim_stitch'))],
 '02_Athletic': [('Training_Top',shell(torso(494,275,229),5,'plum_sport')),('High_Waist_Leggings',shell(pants(448,1090),4,'charcoal_sport')),('Mint_Waistband',ring_skirt([(481,103,112,77),(500,112,115,82)],'mint_sport')),('Mint_Ankle_Cuffs',shell(pants(1073,1090),7,'mint_sport'))],
 '03_Explorer': [('Field_Tunic',shell(torso(565,388,222),10,'forest_canvas')),('Cargo_Trousers',shell(pants(476,1115),8,'sand_canvas')),('Utility_Belt',ring_skirt([(487,113,115,85),(510,124,119,91)],'brown_leather'))],
 '04_Evening': [('Dress_Bodice',shell(torso(488,267,231),6,'midnight_satin')),('A_Line_Skirt',ring_skirt([(470,92,110,68),(490,107,112,75),(520,126,124,89),(560,145,128,103),(600,159,127,108),(650,170,123,111),(710,180,119,114),(770,190,117,116),(830,199,117,119)],'midnight_satin',.025)),('Silver_Sash',ring_skirt([(470,104,110,78),(492,120,113,87)],'silver_satin'))],
 '05_Futuristic': [('Flight_Suit_Torso',shell(torso(512,567,217),6,'graphite_tech')),('Flight_Suit_Legs',shell(pants(469,1120),6,'graphite_tech')),('Violet_Waist_Panel',ring_skirt([(463,100,109,77),(494,119,114,86)],'violet_tech')),('Cyan_Wrist_Cuffs',shell(np.minimum.reduce([y-543,567-y,ax-155]),10,'cyan_tech')),('Cyan_Ankle_Cuffs',shell(pants(1100,1120),10,'cyan_tech'))]
}
report={}
for name,pieces in outfits.items():
 scene=trimesh.Scene()
 for label,m in pieces:scene.add_geometry(m,node_name=label,geom_name=label)
 def post(t):
  t['extras']={'characterFit':'Samantha_Prototype','assetType':'clothing only','rigged':False,'axis':'Y up, +Z front','units':'meters','fitStatus':'static prototype; not animation tested'}
 path=D/(name+'.glb');path.write_bytes(trimesh.exchange.gltf.export_glb(scene,include_normals=True,tree_postprocessor=post)); raw=path.read_bytes(); ln=struct.unpack_from('<I',raw,12)[0]; t=json.loads(raw[20:20+ln]); check=trimesh.load(path,force='scene',process=False); assert all('bufferView' in i and 'uri' not in i for i in t['images']); count=sum(len(m.faces) for m in check.geometry.values());report[name]={'file':path.name,'triangles':count,'character_plus_outfit_triangles':55500+count,'pieces':{k:len(m.faces) for k,m in pieces},'embedded_images':len(t['images']),'bounds_m':check.bounds.tolist(),'bytes':len(raw)};print(name,report[name],flush=True)
(O/'outfit_validation.json').write_text(json.dumps(report,indent=2))
