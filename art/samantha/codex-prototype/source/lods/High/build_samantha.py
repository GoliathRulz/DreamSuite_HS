import numpy as np, cv2, os
from PIL import Image
from scipy.ndimage import gaussian_filter,distance_transform_edt,binary_fill_holes,binary_closing
from scipy.interpolate import PchipInterpolator
from skimage.measure import marching_cubes
import vtk,trimesh
from vtk.util.numpy_support import numpy_to_vtk,numpy_to_vtkIdTypeArray,vtk_to_numpy
R=os.path.dirname(os.path.abspath(__file__)); imgs={i:np.array(Image.open(f'{R}/IMG_{i}.png')) for i in range(2893,2900)}
step=2.5; ys=np.arange(-4,1206,step);xs=np.arange(-6,531,step);ss=np.arange(-15,290,step);shape=(len(ys),len(xs),len(ss));body=np.full(shape,-100.,np.float32)
def ell(field,rows,mirror=False,head=False):
 a=np.array(rows,float); vals=PchipInterpolator(a[:,0],a[:,1:],axis=0,extrapolate=False)(ys)
 for j in np.flatnonzero(np.isfinite(vals[:,0])):
  x0,x1,s0,s1=vals[j];cx=(x0+x1)/2;rx=max((x1-x0)/2,.8);cs=(s0+s1)/2;rs=max((s1-s0)/2,.8)
  if mirror:cx=524-cx
  xx=(xs[:,None]-cx)/rx;zz=(ss[None,:]-cs)/rs
  if head:
   y=ys[j];dx=xs[:,None]-260;d=-19*np.exp(-((y-139)/11)**2-(dx/13)**2)-7*np.exp(-((y-122)/20)**2-(dx/8)**2)-4*np.exp(-((y-166)/8)**2-(dx/20)**2)+4*np.exp(-((y-115)/10)**2-((abs(dx)-29)/17)**2);zz=(ss[None,:]-cs-d*np.clip((cs-ss[None,:])/rs,0,1))/rs
  field[j]=np.maximum(field[j],(1-np.sqrt(xx*xx+zz*zz))*min(rx,rs))
ell(body,[(180,246,280,83,143),(195,229,290,89,143),(220,223,296,92,151),(235,196,327,76,160),(250,160,361,65,166),(270,150,370,48,167),(300,159,364,30,169),(325,170,353,23,165),(350,171,352,29,163),(380,178,346,41,158),(420,184,338,46,155),(448,185,338,46,158),(475,174,350,47,170),(500,164,359,48,182),(530,150,373,50,196),(560,143,381,54,200),(585,140,384,60,198),(605,150,374,70,188),(620,175,350,87,170),(632,237,287,113,145),(639,260,264,126,130)])
for c in [220,302]:ell(body,[(267,c-10,c+10,53,119),(288,c-31,c+31,31,132),(314,c-39,c+39,22,133),(337,c-38,c+38,25,130),(356,c-24,c+24,38,119),(368,c-3,c+3,61,94)])
ell(body,[(30,253,269,97,125),(43,218,304,64,154),(62,203,316,53,162),(83,200,318,51,160),(106,198,319,50,158),(121,198,319,53,151),(137,202,316,54,145),(153,205,313,54,142),(169,214,305,53,138),(181,225,296,63,135),(192,243,280,78,131),(199,255,265,102,123)],head=True)
for c in [199,318]:ell(body,[(102,c-2,c+2,89,104),(112,c-9,c+8,80,112),(133,c-10,c+9,81,115),(151,c-5,c+6,89,109),(160,c-1,c+1,97,101)])
arm=[(233,151,177,109,145),(243,139,190,91,157),(260,132,190,82,160),(285,127,179,85,158),(320,118,174,91,159),(350,109,164,97,155),(380,100,154,102,148),(400,91,145,105,146),(430,77,133,104,144),(460,65,116,99,141),(490,54,102,92,134),(520,42,84,84,125),(550,28,66,77,116),(570,21,60,69,111),(595,12,56,61,107),(620,8,51,57,104),(640,11,36,60,95),(660,13,21,75,85)]
for mirror in [False,True]:ell(body,arm,mirror)
fm=imgs[2893][:,:,3]>127
for j,y in enumerate(ys):
 if not 575<=y<=675:continue
 for lo,hi in [(0,80),(444,524)]:
  col=np.where(fm[int(round(y)),lo:hi])[0]+lo;body[j,(xs<83) if lo==0 else (xs>441),:]=-100
  for seg in np.split(col,np.where(np.diff(col)>1)[0]+1):
   if len(seg)<2:continue
   cx=(seg[0]+seg[-1])/2;rx=max(len(seg)/2,1.5);cs=np.interp(y,[575,610,650,675],[90,82,79,76]);rs=min(15,max(3,rx*.62));body[j]=np.maximum(body[j],(1-np.sqrt(((xs[:,None]-cx)/rx)**2+((ss[None,:]-cs)/rs)**2))*min(rx,rs))
ld=np.array([(575,68,195),(600,63,191),(650,60,183),(700,64,173),(750,75,166),(800,82,161),(835,82,159),(860,87,165),(900,100,177),(930,104,182),(960,105,180),(1000,109,173),(1050,109,166),(1090,110,162),(1110,104,165),(1130,84,170),(1150,39,174),(1170,9,173),(1185,8,151),(1194,14,70)])
for lo,hi in [(85,262),(262,442)]:
 rows=[]
 for y in range(570,1195,5):
  xx=np.where(fm[y,lo:hi])[0]+lo
  if len(xx):rows.append((y,xx.min(),xx.max(),np.interp(y,ld[:,0],ld[:,1]),np.interp(y,ld[:,0],ld[:,2])))
 ell(body,rows)
hair=np.full(shape,-100.,np.float32);a=imgs[2897].astype(float);r,g,b=a[:,:,:3].transpose(2,0,1);yy,xx=np.indices(r.shape);hm=(a[:,:,3]>127)&(yy<483)&(b-r>-43)&(r>85)&(b>g+5);hm=binary_fill_holes(binary_closing(hm,iterations=3))[:,::-1];hd=distance_transform_edt(hm)-distance_transform_edt(~hm)
hr=np.array([(8,75,130),(18,54,170),(35,47,191),(60,48,200),(90,60,204),(120,67,210),(145,66,219),(175,78,241),(200,100,261),(230,106,266),(260,104,266),(290,104,273),(320,110,273),(350,118,258),(380,125,242),(410,133,224),(440,140,211),(460,148,201),(480,166,190)])
for j,y in enumerate(ys):
 if y<7 or y>482:continue
 px=np.where(hm[int(round(y))])[0]
 if len(px)<2:continue
 cx=(px[0]+px[-1])/2+2;rx=max((px[-1]-px[0])/2,2);s0=np.interp(y,hr[:,0],hr[:,1]);s1=np.interp(y,hr[:,0],hr[:,2]);cs=(s0+s1)/2;rs=max((s1-s0)/2,2);f=(1-np.sqrt(((xs[:,None]-cx)/rx)**2+((ss[None,:]-cs)/rs)**2))*min(rx,rs);f=np.minimum(f,np.interp(xs,np.arange(hd.shape[1]),hd[int(round(y))],left=-100,right=-100)[:,None]+2)
 if y>61:
  co=np.interp(y,[62,90,140,190,240,300,400,480],[100,127,130,146,158,171,168,160]);eo=np.interp(y,[62,140,220,300,400,480],[43,56,70,111,122,140]);w=np.interp(y,[62,140,230,350,480],[43,53,77,78,65]);f=np.minimum(f,ss[None,:]-(eo+(co-eo)*np.exp(-(np.abs(xs[:,None]-260)/w)**4)))
 hair[j]=np.maximum(hair[j],f)
locks=[[(18,259,20,78,20),(30,241,35,67,24),(50,220,30,65,23),(72,208,24,69,23),(95,198,20,72,23),(125,190,19,78,23),(151,174,25,86,28),(178,155,30,96,29),(205,151,32,103,30),(231,174,35,89,28),(252,202,22,70,23),(271,208,15,62,16),(289,201,9,61,10),(306,209,3,62,4)],[(12,270,10,100,13),(25,288,34,82,27),(50,307,30,64,25),(77,317,22,58,24),(105,327,21,62,25),(132,339,25,70,28),(154,336,31,78,28),(182,325,29,89,28),(205,333,26,83,26),(231,334,25,72,24),(250,323,21,61,20),(273,311,13,56,16),(290,322,9,59,11),(311,318,3,63,4)],[(145,185,16,110,24),(172,156,21,120,27),(205,128,18,131,25),(230,119,16,139,23),(253,112,23,135,25),(285,112,19,135,24),(310,120,12,140,16),(337,119,3,144,4)],[(145,340,13,105,20),(180,359,17,114,21),(205,380,21,126,25),(240,387,20,137,27),(271,397,19,141,23),(310,395,12,148,15),(335,392,3,153,4)],[(290,168,15,138,23),(330,174,17,137,22),(365,177,17,139,22),(402,180,10,148,16),(429,181,6,155,9),(443,170,2,160,3)],[(280,357,16,137,22),(330,350,17,138,24),(375,345,14,142,19),(411,341,9,147,13),(438,351,2,151,3)]]
for l in locks:ell(hair,[(y,c-r,c+r,s-d,s+d) for y,c,r,s,d in l])
def surface(field,target,sigma):
 v,f,_,_=marching_cubes(gaussian_filter(field,sigma),0,spacing=(step,step,step),allow_degenerate=False);v+=np.array([ys[0],xs[0],ss[0]]);v=v[:,[1,0,2]];p=vtk.vtkPoints();p.SetData(numpy_to_vtk(v.astype(np.float32),deep=True));cells=vtk.vtkCellArray();cells.SetCells(len(f),numpy_to_vtkIdTypeArray(np.c_[np.full(len(f),3),f].astype(np.int64).ravel(),deep=True));poly=vtk.vtkPolyData();poly.SetPoints(p);poly.SetPolys(cells);dec=vtk.vtkQuadricDecimation();dec.SetInputData(poly);dec.SetTargetReduction(max(0,1-target/len(f)));dec.VolumePreservationOn();dec.Update();out=dec.GetOutput();vv=vtk_to_numpy(out.GetPoints().GetData()).copy();ff=vtk_to_numpy(out.GetPolys().GetConnectivityArray()).reshape(-1,3).copy();mesh=trimesh.Trimesh(np.c_[vv[:,0]-262,1194-vv[:,1],140-vv[:,2]],ff,process=False);mesh.fix_normals(multibody=True);return vv,mesh.faces.copy(),mesh.vertex_normals.copy(),mesh.face_normals.copy()
parts=[surface(body,105000,.72),surface(hair,65000,.85)]
for k,(v,f,n,fn) in enumerate(parts):print('mesh',k,len(v),len(f),flush=True)
np.savez_compressed(os.path.join(R,'samantha_geom.npz'),**{f'{k}{a}':p for k,part in enumerate(parts) for a,p in zip('vfnq',part)})
