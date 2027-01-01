"""plan.py line.json song.json --wav song.wav --dir JOB [--theme auto] [--title A --main B] : directs the edit.
Places moves on beats, cuts the song, moves the camera, writes JOB/edit.json. Everything in it can be hand-tuned afterwards."""
import argparse,json,math,os,shutil,chess
from common import history
a=argparse.ArgumentParser();a.add_argument('line');a.add_argument('song');a.add_argument('--wav');a.add_argument('--dir',required=True);a.add_argument('--theme',default='auto')
for k,d in (('title','KIDNAP'),('main','THE KING'),('sub',''),('break-word','RUN.'),('mate-word',''),('handle',''),('song-name',''),('artist','')): a.add_argument('--'+k,default=d)
a=a.parse_args();L=json.load(open(a.line));S=json.load(open(a.song));M=L['moves'];n=len(M);os.makedirs(a.dir,exist_ok=True)
if n<5: raise SystemExit('the line is too short for the format: use a mate in 3 or longer')
if n>21: raise SystemExit('the line is too long: use a mate in 11 or shorter (or start the fen later)')
THEMES=['uranium','ultraviolet','magma','ice','rose','toxicgold']
recent=[h.get('theme') for h in history()][-3:]
theme=a.theme if a.theme!='auto' else next(t for t in THEMES[len(history())%6:]+THEMES if t not in recent)
# ---- beats. Act 1: drop at 8, slow and heavy. Break. Act 2: starts on the second drop and speeds up. Mate on the third drop.
DROP=8;k1=3 if n<=5 else 5;act1=[0,2,4,8,10][:k1];beats=[DROP+x for x in act1]
D2=beats[-1]+(8 if k1==3 else 6);rest=n-k1-1 # plies between the second drop and mate
span=4 if rest<=1 else 8 if rest<=4 else 12 if rest<=9 else 16;gap=[2.]*rest
i=rest-1
while sum(gap)>span and i>=0: gap[i]=1.;i-=1
if sum(gap)>span: gap=[span/rest]*rest
t=D2
for g in gap: beats.append(t);t+=g
MATE=math.ceil((beats[-1]+(5 if rest else 8))/4)*4 if rest else D2;MATE=max(MATE,D2+4);OUT=MATE+8;END=OUT+5;beats.append(MATE)
# ---- pieces and moves
flip=L['attacker']=='b';bd=chess.Board(L['fen']);start={}
for s,p in bd.piece_map().items(): start[('w' if p.color else 'b')+p.symbol().lower()+'_'+chess.square_name(s)]=chess.square_name(s)
at={v:k for k,v in start.items()};K=next(k for k in start if k[1]=='k' and k[0]!=L['attacker']);ev=[];moved=set()
for d,b in zip(M,beats):
    f,to=d['uci'][:2],d['uci'][2:4];pid=at.pop(f);cap=at.pop(d.get('ep') or to,None);at[to]=pid;A=d['side']=='A';i=len(ev);prev=beats[i-1] if i else 0;room=b-prev;last=b==MATE
    nxt=beats[i+1] if i+1<n else END;slow=A and room>=2
    e=dict(b=b,id=pid,to=to,st='bullet' if slow else 'snap' if A else 'hop',ev=f"M{d['mate']-1}" if d.get('mate') and not last else '1-0' if last and not flip else '0-1' if last else ev[-1]['ev'] if ev else 'M')
    if last: e.update(d=2,a=.6,big=2,mate=True,badge='#',spin=int('castle' not in d and d['piece']!='k'))
    elif A: e.update(d=round(min(2.1 if i==0 else 1.35,room*.55),2) if slow else .6,a=.75 if i==0 else .35 if slow else .2,big=1.5 if d.get('sac') and i==0 else 1.2 if d.get('sac') or len(d.get('rays',[]))>1 else 1,badge='!!' if d.get('sac') or len(d.get('rays',[]))>1 else '!',spin=int(slow and d['piece']!='p'))
    else: e.update(d=.7 if room>=2 else .5,a=.35 if room>=2 else .2,badge='✓' if d['capture'] else '➜',**({'big':.8} if d['capture'] else {'big':.9} if b==D2 else {}))
    if cap: e['cap']=cap
    if d.get('rays'): e['rays']=d['rays']
    if d.get('promo'): e['promo']=pid[0]+d['promo']
    ev.append(e);moved.add(pid)
    if d.get('castle'):
        rf,rt=d['castle'];rk=at.pop(rf);at[rt]=rk;r=dict(e,id=rk,to=rt,spin=1);e.update(big=0);[e.pop(x,None) for x in ('rays','badge','mate')];ev.append(r) # the rook gives the check
for e,d in zip([e for e in ev if e.get('big')!=0],M):
    if d['side']=='A': e['san']=d['san']
mate=ev[-1];hero=next((e['id'] for e in ev if e['b']==MATE),mate['id']);wakes=all(e['id']!=hero or e['b']==MATE for e in ev)
# ---- camera
def xy(s): x,y=ord(s[0])-96.5,8.5-int(s[1]);return (8-x,8-y) if flip else (x,y)
pos={k:xy(v) for k,v in start.items()};cam=[];sg=1
def fit(P,pad=2.3,lo=168,hi=265):
    X=[p[0] for p in P];Y=[p[1] for p in P];return sum((min(X),max(X)))/2,sum((min(Y),max(Y)))/2,max(lo,min(hi,1080/(max(X)-min(X)+pad),1500/(max(Y)-min(Y)+pad)))
def key(b,x,y,z,r,w): cam.append([round(b,2),round(x,2),round(y,2),round(z),r,w])
kx,ky=pos[K];first=ev[0];fx,fy=pos[first['id']]
key(0,kx-.2,ky+.95,430,-5,2);key(1.6,kx,ky+.9,400,-2,1.3)
x,y,z=fit([pos[K],pos[first['id']],xy(first['to'])],3.2,150,215);key(3.5,x,y+.3,min(z,195),1.5,3);key(5.1,x,y+.2,z,2,3)
for i,e in enumerate(ev):
    if e.get('big')==0: pos[e['id']]=xy(e['to']);continue
    p0=pos[e['id']];p1=xy(e['to']);A=e['id'][0]==L['attacker'];b0=e['b']-e['d'];prevb=ev[i-1]['b'] if i else 0;sg=-sg
    if e['st']=='bullet' and not e.get('mate'): # push in while time is frozen
        x,y,z=fit([p0,p1,p1],2.6,200,285);key(max(b0-.1,prevb+.9 if i else 6.3),x+(p1[0]-x)*.4,y+(p1[1]-y)*.4,z,-3*sg,3.6)
    pos[e['id']]=p1
    if e.get('mate'): break
    P=[p1,pos[K]]+[xy(r[0]) for r in e.get('rays',[])];x,y,z=fit(P);x+=(p1[0]-x)*.25;y+=(p1[1]-y)*.25;nb=next((q['b'] for q in ev[i+1:] if q['b']>e['b']),MATE)
    if nb==MATE: nb=MATE-4.3
    key(e['b'],x,y,z*.94,3*sg,8);h=e['b']+.9
    while h<nb-(1.6 if nb-e['b']>=2 else 9): # long holds breathe: creep in, snap back on the beat
        key(h,x,y-.1,z*1.05,round(1.2*sg,1),1.4);h2=math.ceil(h/2)*2+(2 if h%2==0 else 0)
        if h2<nb-1.2: key(h2,x,y,z*.94,-sg,7)
        h=h2+.8
# quiet close-ups replace anything scheduled inside them
T=dict(drop=DROP,brk=D2-3.6,d2=D2,wake=MATE-4.6,mate=MATE,out=OUT,end=END)
pk=dict(pos)
def kingat(b):
    p=xy(start[K])
    for e in ev:
        if e['id']==K and e['b']<=b: p=xy(e['to'])
    return p
cam=[c for c in cam if not (T['brk']-.1<=c[0]<D2 or c[0]>=MATE-4.4)]
x,y=kingat(D2-1);s=.25 if x<4 else -.25;key(D2-3.4,x+s,y+.05,480,-3,2.3);key(D2-1.4,x+s*.4,y,560,-5,1.2)
hx,hy=xy(start[hero]) if wakes else [xy(e['to']) for e in ev if e['id']==hero and e['b']<MATE][-1];hz=500
key(MATE-4.3,hx+(.25 if hx<4 else -.25),hy-.05,hz,-4,4.4)
me=[e for e in ev if e['b']==MATE];P=[(hx,hy)]+[xy(e['to']) for e in me]+([xy(start[me[-1]['id']])] if len(me)>1 else []);x,y,z=fit(P,2.6,185,270);key(MATE-2.3,x,y,z*.85,2,4);key(MATE-1.4,x,y,z,4,2.4)
kp=kingat(MATE);P=[kp]+[xy(e['to']) for e in me]+[xy(r[0]) for e in me for r in e.get('rays',[])]+[xy(s) for s in L['net']];x,y,z=fit(P,2.3,165,225)
key(MATE,x,y,z,-4,9)
for j in range(4):
    if j: key(MATE+2*j,x,y,z*.95,(2,-2)[j%2],7)
    key(MATE+2*j+1,x,y,z*1.06,(3.5,-3.5)[j%2],1.3)
hx,hy=xy(next(e['to'] for e in me if e['id']==hero));key(OUT,hx+.3*(1 if hx<4 else -1),hy,330,-3,3.4);key(OUT+1.4,hx,hy,440,2,1.7);key(OUT+3.4,hx,hy,470,4,1.2)
cam.sort(key=lambda c:c[0])
# ---- cut the song to the same shape: every splice is beat-aligned and lands on a drop
B,O=S['B'],S['O'];D=S['drops'];loud=S['loud'];N=S['beats'];lay=[];src=[]
def best(need,avoid=()): # a drop with enough loud music after it and quiet before it
    return max(D,key=lambda d:(min(d['run'],need)/need*3+min(d['quiet_before'],8)/8*2-(3 if d['beat'] in avoid else 0),-d['beat']))['beat']
def put(v,s,m): 
    if lay and abs(lay[-1][0]+lay[-1][2]-v)<1e-6 and abs(lay[-1][1]+lay[-1][2]-s)<1e-6: lay[-1][2]+=m
    else: lay.append([v,s,m])
def fill(v,s,m): # loud music from a drop, looping whole bars if the section is too short
    run=next(d['run'] for d in D if d['beat']==s);run=max(4,min(run,N-s)//4*4)
    while m>1e-6: k=min(m,run);put(v,s,k);v+=k;m-=k
pair=next(((p['beat'],q['beat']) for p in D for q in D if q['beat']-p['beat']==D2-DROP and q['quiet_before']>=1 and p['beat']>=DROP),None)
if pair: d1,d2=pair;put(0,d1-DROP,DROP+D2-DROP)
else:
    c=[d for d in D if d['beat']>=4] or D;d1=max(c,key=lambda d:(min(d['quiet_before'],8)*2+min(d['run'],8),-d['beat']))['beat'];pre=min(DROP,d1);put(DROP-pre,d1-pre,pre);body=D2-4-DROP;fill(DROP,d1,body)
    c=[d for d in D if d['beat']>=4 and d['beat']!=d1] or c;d2=max(c,key=lambda d:(min(d['quiet_before'],4)*2+min(d['run'],12)/3,-d['beat']))['beat'];q=min(4,d2);put(D2-q,d2-q,q)
d3=best(8,(d2,));tens=min(2,d3) # two beats of near-silence borrowed from before a drop
fill(D2,d2,MATE-tens-D2);put(MATE-tens,d3-tens,tens);fill(MATE,d3,8)
fh=[f for f in S['final_hits'] if f+5<N];put(OUT,fh[-1] if fh else d3,5.5 if fh else 5)
word='CHECKMATE';castle=any('castle' in d for d in M[-1:]);checks=sum(bool(d.get('rays')) for d in M if d['side']=='A')
E=dict(version=1,position=L.get('id'),fen=L['fen'],flip=flip,theme=theme,B=B,O=O,T=T,song=dict(name=a.song_name,artist=a.artist,lay=lay),start=start,villain=K,hero=hero,hero_sleeps=wakes,moves=ev,net=L['net'],camera=cam,all_checks=checks==sum(d['side']=='A' for d in M),
 text=dict(top=a.title,main=a.main,sub=a.sub or '  •  '.join(x for x in ('QUEEN SAC' if L['stats']['queen_sac'] else '',f'{checks} CHECKS',f"MATE IN {L['length']}") if x),brk=a.break_word,mate=a.mate_word or ('BY CASTLING' if castle else {'p':'BY A PAWN','n':'BY A KNIGHT','b':'BY A BISHOP','r':'BY A ROOK','q':'BY THE QUEEN','k':'BY THE KING'}[M[-1]['piece']]),handle=a.handle))
json.dump(E,open(os.path.join(a.dir,'edit.json'),'w'),indent=1,ensure_ascii=False)
if a.wav: shutil.copy(a.wav,os.path.join(a.dir,'song.wav'))
print('theme',theme,'| beats',{k:round(v,1) for k,v in T.items()},f'| {END*B:.1f}s');print('moves',[(e.get('san') or e['to'],e['b']) for e in ev]);print('song cuts [video beat, song beat, length]',lay)
