import json,struct,math
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt
import trimesh
R=Path(__file__).resolve().parent; G=np.load(R/'samantha_geom.npz'); refs={}
for i in [2893,2895,2897]:
 a=np.asarray(Image.open(R/f'IMG_{i}.png').convert('RGBA'));r,g,b=a[:,:,:3].astype(float).transpose(2,0,1);y,x=np.indices(r.shape);valid=a[:,:,3]>245
 skin=valid&(r-b>13)&(r>100)&(r-g>17)&(g-b<28);suit=valid&(b-r>12)&(r<128)&(y>195)&(y<655);hair=valid&(y<490)&(r>85)&(b>g+5)&(b-r>-40)&~suit
 if i==2893:
  face=((x-260)/61)**2+((y-125)/76)**2<1;skin|=valid&face&(y>65)&(y<190)&(r-g>10)&(g-b<25);skin|=valid&face&(abs(x-260)<48)&(y>98)&(y<142)&(b>g-8);hair&=~(face&(y>69)&(y<190)&(r-b>0))
 if i==2897:skin&=y>440
 for k,m in [('skin',skin),('suit',suit),('hair',hair),('body',skin|suit)]:
  iy,ix=distance_transform_edt(~m,return_distances=False,return_indices=True);refs[i,k]=a[iy,ix,:3]
def sample(i,k,x,y):
 t=refs[i,k];x=np.clip(np.rint(x).astype(int),0,t.shape[1]-1);y=np.clip(np.rint(y).astype(int),0,t.shape[0]-1);return t[y,x].astype(np.float32)
def color(part,p,n):
 x,y,s=p.T;nx,ny,z=n.T;wf=np.maximum(z,0)**2+.025;wb=np.maximum(-z,0)**2+.025;ws=nx**2
 if part:
  cf=sample(2893,'hair',x,y);cb=sample(2897,'hair',520-x,y*1196/1200);cs=sample(2895,'hair',s,y*1192/1200);wb+=np.maximum(ny,0)**2*.65
 else:
  cf=sample(2893,'body',x,y);cb=sample(2897,'body',520-x,y*1196/1200);head=y<205;limb=(y>635)|((y>235)&(abs(x-262)>np.interp(y,[235,280,350,440,530,620,680],[103,115,102,96,115,130,145])));ws*=np.where(limb,.035,.55);face=head&(s<110)&(z>.1);wf+=np.where(face,4*np.maximum(z,0),0);wb*=np.where(face,.02,1);ws*=np.where(face,.1,1);mix=(cf*wf[:,None]+cb*wb[:,None])/(wf+wb)[:,None];suit=(mix[:,2]-mix[:,0]>13)&(mix[:,0]<130)&(y>200)&(y<640);cs=np.where(suit[:,None],sample(2895,'suit',s,y*1192/1200),sample(2895,'skin',s,y*1192/1200))
 return np.clip((cf*wf[:,None]+cb*wb[:,None]+cs*ws[:,None])/(wf+wb+ws)[:,None],0,255).astype(np.uint8)
scene=trimesh.Scene();stats=[];maxy=max(G['0v'][:,1].max(),G['1v'][:,1].max());miny=min(G['0v'][:,1].min(),G['1v'][:,1].min());scale=1.68/(maxy-miny)
for part,name in [(0,'Samantha_Body_Swimsuit'),(1,'Samantha_Hair')]:
 v,f,n=[G[f'{part}{k}'] for k in 'vfn'];tri=v[f];ns=n[f];edge=np.linalg.norm(tri-np.roll(tri,1,axis=1),axis=2).max(1);sizes=np.where(edge>44,32,np.where(edge>20,16,np.where(edge>8,8,8)));W=2048;placement=np.zeros((len(f),2),int);cy=0
 for sz in [64,32,16,8]:
  ids=np.flatnonzero(sizes==sz);cols=W//sz;placement[ids,0]=np.arange(len(ids))%cols*sz;placement[ids,1]=cy+np.arange(len(ids))//cols*sz;cy+=math.ceil(len(ids)/cols)*sz
 H=2**math.ceil(math.log2(max(cy,1)));atlas=np.zeros((H,W,3),np.uint8);uv=np.zeros((len(f),3,2),np.float32)
 for sz in [64,32,16,8]:
  ids=np.flatnonzero(sizes==sz);pad=1.5;span=sz-4;yy,xx=np.indices((sz,sz));a=np.maximum((xx-pad)/span,0);b=np.maximum((yy-pad)/span,0);tot=np.maximum(a+b,1);a/=tot;b/=tot;bc=np.stack([1-a-b,a,b],axis=-1).reshape(-1,3).astype(np.float32);chunk=max(1,200000//(sz*sz))
  for start in range(0,len(ids),chunk):
   ii=ids[start:start+chunk];p=np.einsum('tk,ikd->itd',bc,tri[ii]).reshape(-1,3);nn=np.einsum('tk,ikd->itd',bc,ns[ii]).reshape(-1,3);nn/=np.maximum(np.linalg.norm(nn,axis=1)[:,None],1e-8);c=color(part,p,nn).reshape(-1,sz,sz,3);px,py=placement[ii].T;atlas[py[:,None,None]+yy,px[:,None,None]+xx]=c
  p=placement[ids];uv[ids,0]=p+[2,2];uv[ids,1]=p+[2+span,2];uv[ids,2]=p+[2,2+span]
 uv[:,:,0]/=W;uv[:,:,1]=1-uv[:,:,1]/H;pos=np.c_[(v[:,0]-262)*scale,(maxy-v[:,1])*scale,(140-v[:,2])*scale];mat=trimesh.visual.material.PBRMaterial(name=name,baseColorTexture=Image.fromarray(atlas),baseColorFactor=[255,255,255,255],metallicFactor=0.,roughnessFactor=.9);mesh=trimesh.Trimesh(vertices=pos[f].reshape(-1,3),faces=np.arange(len(f)*3).reshape(-1,3),vertex_normals=ns.reshape(-1,3),visual=trimesh.visual.texture.TextureVisuals(uv=uv.reshape(-1,2),material=mat),process=False);scene.add_geometry(mesh,geom_name=name,node_name=name);stats.append(dict(name=name,triangles=len(f),geometry_vertices=len(v),exported_vertices=len(mesh.vertices),texture=[W,H]));print(stats[-1],flush=True)
def post(tree):
 tree.setdefault('extensionsUsed',[]).append('KHR_materials_unlit')
 for mat in tree['materials']:mat.setdefault('extensions',{})['KHR_materials_unlit']={}
 if not tree.get('samplers'):
  tree['samplers']=[{}]
  for t in tree.get('textures',[]):t['sampler']=0
 for samp in tree['samplers']:samp.update(dict(magFilter=9729,minFilter=9729,wrapS=33071,wrapT=33071))
 tree['extras']=dict(character='Samantha',status='unrigged prototype; face not accepted',heightMeters=1.68,upAxis='Y',frontAxis='+Z')
path=R/'Samantha_Wardrobe_Phone.glb';path.write_bytes(trimesh.exchange.gltf.export_glb(scene,include_normals=True,tree_postprocessor=post));raw=path.read_bytes();magic,ver,total=struct.unpack_from('<4sII',raw);ln,typ=struct.unpack_from('<I4s',raw,12);tree=json.loads(raw[20:20+ln]);assert magic==b'glTF' and ver==2 and total==len(raw);assert all('uri' not in im and 'bufferView' in im for im in tree['images']);assert all('NORMAL' in p['attributes'] and 'TEXCOORD_0' in p['attributes'] for m in tree['meshes'] for p in m['primitives']);count=sum(tree['accessors'][p['indices']]['count']//3 for m in tree['meshes'] for p in m['primitives']);assert count<=14000
reloaded=trimesh.load(path,force='scene',process=False);report=dict(file=path.name,bytes=len(raw),glb_version=ver,triangles=count,bounds_m=reloaded.bounds.tolist(),height_m=float(reloaded.extents[1]),embedded_images=len(tree['images']),skins=len(tree.get('skins',[])),mesh_details=stats,extensionsUsed=tree.get('extensionsUsed',[]));(R/'Samantha_validation.json').write_text(json.dumps(report,indent=2));print(report,flush=True)
