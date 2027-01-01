"""audio.py JOB : cuts the song per edit.json, adds sound design on every move, writes mix.wav and eq.json."""
import numpy as np,soundfile as sf,subprocess,io,json,sys,os,pathlib
from common import SFX
J=pathlib.Path(sys.argv[1]);E=json.load(open(J/'edit.json'));T=E['T'];B,O=E['B'],E['O'];SR=48000;FPS=60;DUR=T['end']*B;N=int(DUR*SR)
def load(p): return sf.read(io.BytesIO(subprocess.run(['ffmpeg','-v','error','-i',str(p),'-ac','2','-ar',str(SR),'-f','wav','-'],capture_output=True,check=True).stdout))[0]
src=load(J/'song.wav');mu=np.zeros((N+SR,2));pre=.012
for vb,sb,n in E['song']['lay']: # short equal-power crossfade on every splice, always on the beat grid
    a=int((O+sb*B-pre)*SR);e=int((O+(sb+n)*B+pre)*SR);pad=max(0,-a);s=np.vstack([np.zeros((pad,2)),src[max(0,a):e]]);i=int(2*pre*SR)
    if len(s)<4*i: continue
    s=s.copy();s[:i]*=np.sin(np.linspace(0,np.pi/2,i))[:,None];s[-i:]*=np.cos(np.linspace(0,np.pi/2,i))[:,None];o=int((vb*B-pre)*SR)
    if o<0:s=s[-o:];o=0
    s=s[:len(mu)-o];mu[o:o+len(s)]+=s
mu=mu[:N];m=mu.mean(1);n=4096;w=np.hanning(n);f=np.fft.rfftfreq(n,1/SR);ed=np.geomspace(40,11000,41);p=np.pad(m,(n,2*n));bands=[(f>=x)&(f<max(y,x+13)) for x,y in zip(ed,ed[1:])];q=[]
for i in range(int(DUR*FPS)+2): c=int(i/FPS*SR)+n;s=np.abs(np.fft.rfft(p[c-n//2:c+n//2]*w));q.append([s[b].max() for b in bands])
q=np.log1p(np.array(q)*np.linspace(1,5,40));lo,hi=np.percentile(q,30),np.percentile(q,99);q=np.clip((q-lo)/(hi-lo),0,1)**1.5
for i in range(1,len(q)):q[i]=np.maximum(q[i],q[i-1]*.87)
json.dump(np.round(q,3).tolist(),open(J/'eq.json','w'))
S={x.stem:load(x) for x in SFX.glob('[!.]*.mp3')};fx=np.zeros((N,2))
def put(k,b,g,dur=None,rate=1,end=False):
    y=S[k]
    if not end: e=np.abs(y).max(1);y=y[max(0,int(np.argmax(e>e.max()*.25))-96):]
    if rate!=1:i=np.arange(0,len(y)-1,rate);y=np.stack([np.interp(i,np.arange(len(y)),y[:,c]) for c in (0,1)],1)
    if dur:y=y[:int(dur*SR)].copy();j=min(len(y),int(.08*SR));y[-j:]*=np.linspace(1,0,j)[:,None]
    y=y/np.abs(y).max()*g;a=int(b*B*SR)-(len(y) if end else 0)
    if a<0:y=y[-a:];a=0
    y=y[:max(0,N-a)];fx[a:a+len(y)]+=y
duck=np.ones(N);RL=len(S['riser'])/SR
for m in E['moves']:
    b,d,g=m['b'],m['d'],min(1,m.get('big') or .3)
    if m.get('big')==0: continue
    if m['st']=='bullet': put('swipe2',b-d,.32*g,rate=.7);put('riser',b,.2*g,rate=RL/max(.5,d*B),end=True);put('boom',b,.36*g,1.1);put('place2',b,.4,.3)
    elif m['st']=='snap': put('swipe',b-.4,.25);put('place2',b,.5,.3);put('boom2',b,.25,.5)
    else: put('place',b,.42,.25,.95);put('swipe',b-.5,.14)
    if m.get('cap'): put('glass',b,.26);put('bone',b,.2,.4)
    if m['st']!='hop': a=int(b*B*SR);j=min(int(.14*SR),N-a);duck[a:a+j]=np.linspace(.78,1,j)
put('boom',T['d2'],.34,1.2);put('glass2',T['mate']-2.98,.22,rate=1.5);put('place2',T['mate']-2.98,.4,.25,1.4);put('place',T['mate']+1.4,.45,.3,.7);put('place',T['mate']+1.75,.2,.2,.9)
for i in range(6):put('bone',T['d2']-3.1+i*.5,.05,.1,1.6)
y=mu/np.abs(mu).max()*.8*duck[:,None]+fx*.9;j=int(.9*SR);y[-j:]*=(np.cos(np.linspace(0,np.pi/2,j)))[:,None];sf.write(J/'raw.wav',y*.86,SR,subtype='FLOAT')
subprocess.run(['ffmpeg','-v','error','-y','-i',str(J/'raw.wav'),'-af','aresample=192000,alimiter=limit=0.8:attack=2:release=60:level=false,aresample=48000','-c:a','pcm_s24le',str(J/'mix.wav')],check=True);os.remove(J/'raw.wav');print(f'audio ok {DUR:.2f}s')
