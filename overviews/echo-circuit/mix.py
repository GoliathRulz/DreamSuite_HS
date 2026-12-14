import numpy as np, math,wave,json,textwrap
rate=44100;fps=24
lines=json.load(open('script.json'))
def stamp(t):
 ms=round(t*1000);return f'{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}'
subs=[];seq=[];vs=[];pos=0
for i,scene in enumerate(lines):
 a=pos+.34;times=[]
 for j,line in enumerate(scene):
  v=np.load(f'{i}-{j}.npy');v=np.interp(np.arange(round(len(v)*rate/24000))*24000/rate,np.arange(len(v)),v)
  times.append(a-pos);vs.append((round(a*rate),v));end=a+len(v)/rate
  subs.append(f'{len(subs)+1}\n{stamp(a)} --> {stamp(end)}\n'+textwrap.fill(line,44)+'\n')
  a=end+(.38 if i==7 else .13)
 nf=math.ceil((end-pos+(.68 if i!=7 else 1.95))*fps);seq.append([nf,times]);pos+=nf/fps
json.dump(seq,open('seq.json','w'));print(pos,seq)
open('captions.srt','w').write('\n'.join(subs))
N=round(pos*rate);audio=np.zeros(N)
for start,v in vs:audio[start:start+len(v)]+=v*.77/max(.25,np.max(abs(v)))
music=np.zeros((N,2));beat=.54
def tone(start,dur,midi,amp,pan,pad=False):
 a=int(start*rate);m=min(int(dur*rate),N-a)
 if m<=0:return
 t=np.arange(m)/rate;hz=440*2**((midi-69)/12)
 env=np.minimum(1,t/(.55 if pad else .024))*np.minimum(1,np.maximum(0,dur-t)/(.65 if pad else .16))
 if not pad:env*=np.exp(-t*3.2)
 sig=amp*env*(np.sin(2*np.pi*hz*t)+.23*np.sin(2*np.pi*hz*2.002*t))
 music[a:a+m,0]+=sig*(1-pan);music[a:a+m,1]+=sig*pan
chords=[[52,59,62,66],[55,59,62,69],[50,57,61,64],[48,55,59,64]]
for b in range(math.ceil(N/rate/(8*beat))):
 chord=chords[b%4];st=b*8*beat
 for j,no in enumerate(chord):tone(st,8*beat+.55,no,.022,.25+.15*j,True)
 for k,j in enumerate([3,1,2,0,1,3,0,2]):tone(st+k*beat,1.15,chord[j]+12,.029,.3+.4*(k%2))
 tone(st,2.4,chord[0]-12,.05,.5)
t=np.arange(N)/rate;music*=np.minimum(1,np.minimum(t/.8,(N/rate-t)/1.7))[:,None]
mix=np.clip(audio[:,None]+music,-.98,.98)
with wave.open('mix.wav','wb') as f:f.setparams((2,2,rate,0,'NONE',''));f.writeframes((mix*32767).astype('<i2').tobytes())
