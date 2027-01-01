"""keybeats.py JOB : the beats worth looking at when reviewing an edit (mid-flight, just after each landing, close-ups, mate, outro)."""
import json,sys
E=json.load(open(sys.argv[1]+'/edit.json'));T=E['T'];b=[0,2.5,5.2]
for m in E['moves']:
    if m.get('big')==0: continue
    if m['st']=='bullet': b.append(m['b']-m['d']*.3)
    b.append(m['b']+.45)
b+=[T['d2']-1.2,T['mate']-3.1,T['mate']+2.6,T['mate']+5,T['out']+2,T['end']-1];print(' '.join(map(str,sorted({round(x,2) for x in b})[:40])))
