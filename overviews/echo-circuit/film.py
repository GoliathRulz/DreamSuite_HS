from PIL import Image,ImageDraw,ImageFont
import math,random,json,numpy as np,subprocess as sp,sys
from functools import lru_cache
seq=json.load(open('seq.json'));W,H=1280,720
white='#f3efe5';pale='#bfcbd6';mint='#94f1d7';gold='#ffba8f';lilac='#c9b7ff'
@lru_cache(None)
def font(s,f):
 if sys.platform=='win32':return ImageFont.truetype('C:/Windows/Fonts/'+['consola.ttf','georgia.ttf','georgiai.ttf','segoeuisl.ttf'][f],s)
 return ImageFont.truetype('/usr/share/fonts/truetype/'+['dejavu/DejaVuSansMono.ttf','liberation/LiberationSerif-Regular.ttf','liberation/LiberationSerif-Italic.ttf','artifacts/lato/Lato_400Regular.ttf'][f],s)
def txt(x,y,v,c=white,s=18,f=0,limit=1200):
 while font(s,f).getlength(v)>limit:s-=1
 d.text((x,y),v,c,font=font(s,f),anchor='lt')
y,x=np.mgrid[0:H,0:W];noise=np.random.default_rng(30).normal(0,1.1,(H,W))
g=np.exp(-((x-1030)/470)**2-((y-400)/330)**2);g2=np.exp(-((x-330)/700)**2-((y-750)/230)**2)
bg=Image.fromarray(np.uint8(np.clip(np.stack([10+36*g+25*g2+noise,17+20*g+14*g2+noise,32+53*g+35*g2+noise],-1),0,255)))
d=ImageDraw.Draw(bg);rnd=random.Random(71)
for _ in range(550):
 a=rnd.randrange(W);b=rnd.randrange(H);v=rnd.randint(45,110);d.point((a,b),fill=(v,v,v+20))
for k in range(30):
 d.line([(a,601+k*5+30*math.sin(a/193+k*.04)+12*math.sin(a/77+k*.07)+17*math.sin(a/341-k*.09)) for a in range(0,W+6,6)],fill=(33+k//2,53+k//2,74+k//2))
scenes=[
('THE GAME   /   ECHO CIRCUIT','Rewind time.','Keep the boost?','One gate. Two rewards. An endless exploit.'),
('WHAT IT IS','DreamSuite','Harness Studio','A desktop workspace for building with AI'),
('PROMPT ENGINEERING','Describe the rule.','Did the game obey it?','One boost per gate, per racer, per lap.'),
('REACTIVE HARNESS ENGINEERING','Replay the bug.','Count the boosts.','The team saves the rule and its test.'),
('THE FIX','Same gate.','Different lap.','Rewinds keep the count. A new lap resets it.'),
('WHY RHE','The next developer','changes the physics.','The project still checks the boost rule.'),
('THE BENEFITS','Catch repeat bugs.','Ship with evidence.','Spend less time fixing the same mistake.'),
('DREAMSUITE HARNESS STUDIO','You Dream It ...','Make It ...','Deliver it with confidence ...')]
def rings(t):
 for j in range(6):
  r=63+j*21;a=j*37+t*(6+j);d.arc((972-r,350-r,972+r,350+r),a,a+275,[mint,'#466174',lilac,'#496078',gold,'#405568'][j],2)
 txt(940,330,'DS',mint,49,1)
def panel(s):
 d.rounded_rectangle((704,157,1215,556),18,'#111d30','#405875',2);txt(730,182,s,mint,16);d.line((730,216,1188,216),'#364960')
def race(i,t,T):
 if i==0:a,b,c=T[1]+.36,T[1]+1.13,T[1]+2
 elif i==3:a,b,c=T[1]+1,T[1]+2,T[1]+3
 else:a,b,c=.97,1.88,2.8
 lap=i==4 and t>T[1]+1.68
 if lap:a=T[1]+2.4;b=c=100
 phase=np.interp(t,[0,a-.37,a+.37,b-.36,b+.36,c-.36,c+.36] if not lap else [0,a-.37,a+.37],[0,0,1,1,0,0,1] if not lap else [0,0,1])
 count=int(t>=a)+int(t>=c and i!=4)
 panel('ECHO CIRCUIT    /    LAP 0'+str(1+lap))
 d.rectangle((710,223,1209,469),'#181932')
 for j in range(52):
  d.line((710,312+j,1209,312+j),(40+j,33+j//3,78+j))
 for j in range(100):
  if j>54 and j%8<3:continue
  z=math.sqrt(2500-(j-50)**2);d.line((1062-z,250+j,1062+z,250+j),(255,184-j,143+j))
 for j in range(27):
  x=710+j*19-int(t*34)%19;h=365-((j+int(t*34)//19)*43%72)
  if x+16<710:continue
  d.rectangle((max(710,x),h,min(x+16,1209),369),'#10172d')
  if x<710 or x>1199:continue
  for k in range(h+6,362,10):d.line((x+5,k,x+8,k),'#695fa2')
 d.rectangle((710,367,1209,469),'#0b162d')
 for j in range(9):d.line((710,368+j*j*1.55,1209,368+j*j*1.55),'#37345f')
 for j in range(-10,11):
  o=(j+((t*1.2)%1))*24
  if abs(o)<120:d.line((960+o,368,960+o*2,469),'#474074')
 color=gold if count==2 else mint
 for w,col in [(10,'#394668'),(3,color)]:
  d.ellipse((939,284,989,438),outline=col,width=w)
 for j in range(2):
  x=950+12*j;d.line([(x,352),(x+8,361),(x,370)],color,3)
 x=int(835+phase*266);y=374+int(4*math.sin(t*5))
 def poly(coords,col):d.polygon([(x+u,y+v) for u,v in coords],col)
 poly([(-48,-6),(-116+int(6*math.sin(t*30)),1),(-46,6)],mint)
 poly([(-58,-19),(-24,-11),(17,-13),(75,4),(-30,16),(-51,6)],'#8268cd')
 poly([(-51,-9),(-11,-25),(8,-24),(32,-8),(75,4),(2,1)],white)
 poly([(-33,-11),(-8,-22),(5,-21),(24,-9)],'#295071')
 poly([(-24,5),(-66,24),(42,6)],lilac);poly([(-42,18),(-25,9),(14,7)],'#342f5b')
 txt(730,237,'GATE 07',pale,15)
 txt(731,500,'BOOSTS   '+str(count),color,22)
 state='REWIND' if b-.36<t<b+.36 else 'FAIL' if count==2 else 'PASS' if i==4 and count else 'RACING'
 txt(1069,501,state,color,19)
def rows(i,t):
 hd,data={2:('PROMPT   /   BOOST GATES',[('PLAYER ACTION','Cross a boost gate'),('LIMIT','One reward per lap'),('OPEN QUESTION','What happens after a rewind?')]),5:('CHANGE   /   REWIND PHYSICS',[('TRIGGER','Rewind code changed'),('SAVED RULE','Run the boost checks'),('RESULT','Both checks passed')]),6:('RELEASE REVIEW   /   ECHO CIRCUIT',[('PASS    /    SAME LAP','No extra boost after rewind'),('PASS    /    NEXT LAP','Boost available again'),('DECISION','Ready for team review')])}[i]
 panel(hd)
 for j,(name,val) in enumerate(data):
  y=260+j*92
  if t<j*(2.65 if i!=6 else 1.8):continue
  if j:d.line((746,y-62,746,y),'#4d747e',2)
  r=6+int(2*math.sin(t*2-j));col=[mint,lilac,gold][j];d.ellipse((746-r,y-r,746+r,y+r),fill=col)
  txt(773,y-6,name,col,16);txt(773,y+20,val,white,25,3,408)
def frame(i,k):
 global d
 im=bg.copy();d=ImageDraw.Draw(im);t=k/24;n,T=seq[i];tag,l1,l2,sub=scenes[i]
 txt(65,43,'D R E A M S U I T E');txt(980,45,'HARNESS STUDIO  /  INTRO',pale,15);d.line((65,84,1215,84),'#34475b')
 txt(66,209,tag,mint);off=int(12*max(0,1-t/.5)**2)
 txt(61,264+off,l1,white,60,1,620)
 if i!=7 or t>=T[1]-.1:txt(61,346+off,l2,lilac,58,2,620)
 if i!=7 or t>=T[2]-.1:txt(65,464,sub,pale if i!=7 else white,26 if i!=7 else 36,3,619)
 if i==7 and t>=T[3]-.1:txt(65,526,'DreamSuite',mint,38,1)
 if i in [1,7]:rings(t)
 elif i in [0,3,4]:race(i,t,T)
 else:rows(i,t)
 for j in range(8):
  a=65+j*145;d.line((a,665,a+129,665),'#3a4a60',2)
  frac=1 if i>j else (k+1)/n if i==j else 0
  if frac:d.line((a,665,a+129*frac,665),mint,3)
 return Image.blend(bg,im,min(1,(k+1)/9,(n-k)/9)) if k<9 or k>n-9 else im
sheet=Image.new('RGB',(960,1080))
for i,(n,T) in enumerate(seq):sheet.paste(frame(i,n-20).resize((480,270)),(480*(i%2),270*(i//2)))
sheet.save('sheet.jpg',quality=94)
if len(sys.argv)>1:quit()
proc=sp.Popen('ffmpeg -loglevel error -y -f rawvideo -pix_fmt rgb24 -s 1280x720 -r 24 -i - -i mix.wav -i captions.srt -map 0:v -map 1:a -map 2:s -c:v libx264 -threads 5 -preset veryfast -crf 18 -pix_fmt yuv420p -c:a aac -b:a 192k -c:s mov_text -metadata:s:s:0 language=eng -movflags +faststart DreamSuite-Intro.mp4'.split(),stdin=sp.PIPE)
for i,(n,T) in enumerate(seq):
 for k in range(n):proc.stdin.write(frame(i,k).tobytes())
proc.stdin.close();assert proc.wait()==0
