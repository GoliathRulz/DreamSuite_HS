from pathlib import Path
import numpy as np,trimesh
from PIL import Image,ImageDraw
R=Path('/mnt/data'); A=R/'Samantha_Assets'; exec((R/'preview_samantha.py').read_text().split('s=trimesh.load')[0]); exec((R/'preview_samantha.py').read_text().split('def render(')[1].split('angles=')[0].join(['def render(','']))
# Compare aligned, frontal faces. All renders read exported GLBs rather than source geometry.
ref=Image.open(R/'IMG_2893.png').convert('RGBA').crop((145,0,375,240)); bg=Image.new('RGBA',ref.size,(248,248,248,255));bg.alpha_composite(ref);ref=bg.convert('RGB').resize((460,480));sheet=Image.new('RGB',(460*4,510),'white');sheet.paste(ref,(0,30));d=ImageDraw.Draw(sheet);d.text((8,8),'REFERENCE ART',fill='black')
for i,name in enumerate(['High','PC','Phone'],1):
 s=trimesh.load(A/'characters'/f'Samantha_{name}.glb',force='scene',process=False);sheet.paste(render(0,460,480,1420,1.52),(460*i,30));d.text((460*i+8,8),name+' exported GLB (front)',fill='black')
sheet.save(A/'previews'/'Samantha_LOD_face_check.jpg',quality=95)
# high 8-view turntable
s=trimesh.load(A/'characters'/'Samantha_High.glb',force='scene',process=False);angles=list(range(0,360,45));w=300;h=670;sheet=Image.new('RGB',(w*len(angles),h+25),'white');d=ImageDraw.Draw(sheet)
for i,ang in enumerate(angles):sheet.paste(render(ang,w,h,375,.84),(i*w,25));d.text((i*w+8,8),f'High / {ang} deg',fill='black')
sheet.save(A/'previews'/'Samantha_High_turnaround.jpg',quality=94)
# high faces at different angles, no claim of matching source
sheet=Image.new('RGB',(460*5,510),'white');d=ImageDraw.Draw(sheet)
for i,ang in enumerate([0,45,90,270,315]):sheet.paste(render(ang,460,480,1420,1.52),(i*460,30));d.text((i*460+8,8),f'High / {ang} deg',fill='black')
sheet.save(A/'previews'/'Samantha_High_face_angles.jpg',quality=94)
