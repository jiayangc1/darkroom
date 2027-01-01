"""analyze_song.py song.wav -o song.json : constant-tempo beat grid, per-beat loudness, drops and the final hit."""
import argparse,json,subprocess,numpy as np
a=argparse.ArgumentParser();a.add_argument('wav');a.add_argument('-o',default='song.json');a.add_argument('--bpm',type=float,help='hint if the detected tempo is half/double');a.add_argument('--debug',action='store_true');a=a.parse_args()
sr=44100;y=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',a.wav,'-t','240','-ac','1','-ar',str(sr),'-f','f32le','-'],capture_output=True,check=True).stdout,np.float32).astype(float);dur=len(y)/sr
# onset envelope: log-spectral flux (plain numpy; librosa/numba segfaults on some macOS builds)
h=128;n=1024;w=np.hanning(n);F=(len(y)-n)//h;env=np.zeros(F);kick=np.zeros(F);prev=None
for s in range(0,F,4096):
    idx=np.arange(s,min(F,s+4096))[:,None]*h+np.arange(n);M=np.log1p(50*np.abs(np.fft.rfft(y[idx]*w,axis=1))[:,1:400]);A=np.vstack([M[:1] if prev is None else prev,M]);env[s:s+len(M)]=np.maximum(np.diff(A,axis=0),0).mean(1);prev=M[-1:];kick[s:s+len(M)]=np.maximum(np.diff(A[:,:4],axis=0),0).mean(1)
env-=env.mean();tt=(np.arange(F)*h+n/2)/sr
if a.bpm: bpm=a.bpm
else: # autocorrelation, weighted towards the 90-170 range edits live in
    ac=np.fft.irfft(np.abs(np.fft.rfft(env,2*F))**2)[:F];c=np.arange(70,190,.25);lag=60/c*sr/h;v=sum(wt*np.interp(lag*m,np.arange(F),ac) for m,wt in ((1,1),(2,.8),(4,.8)));bpm=float(c[np.argmax(v*np.exp(-.5*(np.log2(c/125)/.45)**2))])
while bpm<88:bpm*=2
while bpm>176:bpm/=2
# refine: strongest spectral line of the onset envelope (beat + 2nd/4th harmonics) near the estimate
def score(f): return sum(w*abs(np.exp(-2j*np.pi*f*m*tt)@env) for m,w in ((1,1),(2,1),(4,.7)))
f0=bpm/60
for span,n in ((.05,161),(.004,41),(.0004,41)):
    c=np.linspace(f0*(1-span),f0*(1+span),n);f0=c[int(np.argmax([score(f) for f in c]))]
B=1/f0
k=max(1,int(sr*.004));full=np.sqrt(np.convolve(y**2,np.ones(k)/k,'same'))[::44];dt=44/sr
def rms(t,d=B): s=y[max(0,int(t*sr)):int((t+d)*sr)];return float(np.sqrt((s**2).mean())) if len(s) else 0.
cs=np.concatenate([[0],np.cumsum(full**2)])
def edge(t,w): # where the level steps up near t: compare 120 ms after with 120 ms before, then find the sharp attack
    k=int(.12/dt);i=np.arange(max(k,int((t-w)/dt)),min(len(full)-k-1,int((t+w)/dt)))
    if len(i)<30: return t
    st=np.sqrt((cs[i+k]-cs[i])/k)-np.sqrt((cs[i]-cs[i-k])/k);j=i[int(np.argmax(st))];lo=max(20,j-int(.03/dt));z=full[lo-10:j+int(.03/dt)+10];d=z[20:]-z[:-20];return (lo+int(np.argmax(d)))*dt
# loud sections on a fine time grid -> provisional drops -> grid phase
g=np.array([rms(i*B/4,B/2) for i in range(int(dur/(B/4)))]);hi=np.percentile(g,88)
cand=[i for i in range(8,len(g)-16) if g[i:i+16].mean()>.72*hi and g[i-6:i-1].mean()<.5*hi and g[i]>=.6*hi and g[i-1]<.75*hi]
ed=[]
for i in cand:
    t=edge(i*B/4,.3)
    if not ed or t-ed[-1]>2*B: ed.append(t)
if a.debug: print('edges',np.round(ed,3))
# phase: where onsets and kicks pile up when the song is folded on one beat
def fold(e,t0):
    n=int((len(e)*h/sr-1)/B);ph=np.arange(0,B,.002);return ph,np.array([np.interp(t0+x+np.arange(n)*B,tt,e).mean() for x in ph])
ph,c1=fold(np.maximum(env,0),0);_,c2=fold(kick,0);c=c1/c1.max()+1.5*c2/c2.max();O=float(ph[int(np.argmax(c))])
def conc(p): return float(c[int(round((p%B)/.002))%len(c)])
if a.debug: print('fold peak',round(O,3),'B',round(B,5),'score by 1/8 beat',np.round([c[int(i*len(c)/8)] for i in range(8)],2))
if ed: # drop edges are sharper than the fold: use them when they agree with it (or are nearly as strong)
    z=np.mean(np.exp(2j*np.pi*np.array(ed)/B));pe=float((np.angle(z)/(2*np.pi)*B)%B);near=max(conc(pe+x) for x in np.arange(-.02,.021,.004))
    gap=abs((pe-O+B/2)%B-B/2)
    if abs(z)>.9 and (gap<.045 or (len(ed)>=3 and near>.8*c.max())): O=pe
if len(ed)>1: # least squares over on-grid drop edges pins tempo + phase to a few ms
    n=np.round((np.array(ed)-O)/B);good=abs(np.array(ed)-O-n*B)<.05
    if good.sum()>2 and np.ptp(n[good])>=16: p=np.polyfit(n[good],np.array(ed)[good],1);B,O=float(p[0]),float(p[1])
q=int(np.floor(O/B));O-=q*B
N=int((dur-O)/B);L=np.array([rms(O+i*B) for i in range(N)]);ref=np.percentile(L,85);L=L/ref
loud=L>.6;quiet=L<.42
drops=[]
for i in range(2,N-6):
    if loud[i] and loud[i:i+8].mean()>=.75 and L[max(0,i-2):i].mean()<.62 and L[i]-L[i-1]>.2 and (not drops or i-drops[-1]['beat']>=4):
        run=0
        while i+run<N and (loud[i+run] or (i+run+1<N and loud[i+run+1])): run+=1
        pre=0
        while i-pre-1>=0 and L[i-pre-1]<.62: pre+=1
        t=edge(O+i*B,.12);drops.append(dict(beat=i,time=round(float(O+i*B),3),edge_ms=round((t-O-i*B)*1000),run=run,quiet_before=pre))
if not drops:
    i=8+int(np.argmax([L[j:j+8].mean()-L[j-8:j].mean() for j in range(8,N-8)]));drops=[dict(beat=i,time=round(float(O+i*B),3),edge_ms=0,run=N-i,quiet_before=0,weak=True)]
ends=[i for i in range(4,N-4) if loud[i-2:i].all() and L[i]>.5 and L[i+2:i+5].mean()<.42]
on=[d for d in drops if abs(d['edge_ms'])<=25]
good=[d for d in on if d['run']>=12 and d['quiet_before']>=2]
usable=len(good)>=2 and any(d['quiet_before']>=3 for d in good) and not any(d.get('weak') for d in on)
if usable: drops=on
out=dict(usable=usable,file=a.wav,duration=round(dur,2),bpm=round(60/B,3),B=B,O=O,beats=N,drops=drops,final_hits=ends,loud=[round(float(v),2) for v in L])
json.dump(out,open(a.o,'w'))
print(f"bpm {60/B:.3f}  first beat {O:.3f}s  {N} beats")
for d in drops: print('drop',d)
print('final hits',ends)
if any(abs(d['edge_ms'])>25 for d in drops): print('WARNING: some drops sit >25 ms off the grid; the song may drift or the tempo may be wrong (try --bpm)')
if drops[0].get('weak'): print('WARNING: no clear quiet-to-loud drop; pick another version or song')
