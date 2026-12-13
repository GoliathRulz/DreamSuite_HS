from pathlib import Path
import json, struct, numpy as np, trimesh, vtk
from vtk.util.numpy_support import numpy_to_vtk,numpy_to_vtkIdTypeArray,vtk_to_numpy
R=Path(__file__).resolve().parent; A=R/'Samantha_Assets'; G=np.load(R/'samantha_geom.npz'); top=max(G['0v'][:,1].max(),G['1v'][:,1].max()); bottom=min(G['0v'][:,1].min(),G['1v'][:,1].min()); scale=1.68/(top-bottom)

def decimate(m,target):
 if len(m.faces)<=target:return m
 p=vtk.vtkPoints();p.SetData(numpy_to_vtk(m.vertices.astype(np.float32),deep=True));c=vtk.vtkCellArray();f=np.asarray(m.faces);c.SetCells(len(f),numpy_to_vtkIdTypeArray(np.c_[np.full(len(f),3),f].astype(np.int64).ravel(),deep=True));pd=vtk.vtkPolyData();pd.SetPoints(p);pd.SetPolys(c);d=vtk.vtkQuadricDecimation();d.SetInputData(pd);d.SetTargetReduction(1-target/len(f));d.VolumePreservationOn();d.Update();o=d.GetOutput();v=vtk_to_numpy(o.GetPoints().GetData()).copy();ff=vtk_to_numpy(o.GetPolys().GetConnectivityArray()).reshape(-1,3).copy();uv=np.c_[np.clip((v[:,0]/scale+262)/524,0,1),np.clip(1-(top-v[:,1]/scale)/1200,0,1)];return trimesh.Trimesh(v,ff,visual=trimesh.visual.texture.TextureVisuals(uv=uv,material=m.visual.material),process=False)
report={}
for platform,cap,base in [('PC',20000,40000),('Phone',6000,14000)]:
 dst=A/'outfits'/platform;dst.mkdir(exist_ok=True)
 report[platform]={}
 for path in sorted((A/'outfits').glob('*.glb')):
  s=trimesh.load(path,force='scene',process=False);total=sum(len(m.faces) for m in s.geometry.values());ratio=min(1,cap/total);out=trimesh.Scene();pieces={}
  for name,m in s.geometry.items():
   target=max(2,int(len(m.faces)*ratio)-2) if ratio<1 else len(m.faces);mesh=decimate(m,target);out.add_geometry(mesh,node_name=name,geom_name=name);pieces[name]=len(mesh.faces)
  def post(t):t['extras']={'characterFit':'Samantha','assetType':'clothing only','rigged':False,'axis':'Y up, +Z front','units':'meters','tier':platform,'fitStatus':'static prototype; no animation tests'}
  output=dst/path.name;output.write_bytes(trimesh.exchange.gltf.export_glb(out,include_normals=True,tree_postprocessor=post));raw=output.read_bytes();ln=struct.unpack_from('<I',raw,12)[0];t=json.loads(raw[20:20+ln]);loaded=trimesh.load(output,force='scene',process=False);n=sum(len(m.faces) for m in loaded.geometry.values());assert n<=cap and n+base<=cap+base;assert all('bufferView' in i and 'uri' not in i for i in t['images']);report[platform][path.stem]={'triangles':n,'dressed_total':n+base,'pieces':pieces,'embedded_images':len(t['images']),'bytes':len(raw)}
(A/'outfit_lod_validation.json').write_text(json.dumps(report,indent=2)); print(json.dumps(report,indent=2))
