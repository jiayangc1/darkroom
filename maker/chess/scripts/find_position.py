"""find_position.py [--source famous|lichess|any] [--count 5] : ranked, unused mating lines. --use ID -o line.json writes one."""
import argparse,json,io,random,time,urllib.request,pathlib,chess,chess.pgn
from concurrent.futures import ThreadPoolExecutor
from common import history,STATE
from check_line import build
a=argparse.ArgumentParser();a.add_argument('--source',default='any',choices=['any','famous','lichess']);a.add_argument('--count',type=int,default=5);a.add_argument('--use');a.add_argument('-o',default='line.json');a.add_argument('--secs',type=float,default=4);a=a.parse_args()
POOL=STATE/'candidates.json';STATE.mkdir(parents=True,exist_ok=True)
if a.use:
    c=next((c for c in json.loads(POOL.read_text()) if c['id']==a.use),None)
    if not c: raise SystemExit('unknown id; run a search first')
    r=build(c['fen'],c['moves'],a.secs);r.update(id=c['id'],title=c.get('title'),credit=c.get('credit'));json.dump(r,open(a.o,'w'),indent=1)
    print(' '.join(d['san'] for d in r['moves']));print(r['stats']);print('\n'.join('PROBLEM '+p for p in r['problems']) or f"VERIFIED forced mate in {r['length']} -> {a.o}");raise SystemExit(bool(r['problems']))
used={h.get('position') for h in history()};fens={h.get('fen') for h in history()};C=[]
if a.source!='lichess':
    for g in json.loads((pathlib.Path(__file__).parent.parent/'references/famous.json').read_text()): C.append(dict(g,moves=g['moves'].split()))
if a.source!='famous':
    def get(theme):
        try:
            q=urllib.request.Request(f'https://lichess.org/api/puzzle/batch/{theme}?nb=30',headers={'User-Agent':'chess-edit/1.0'});return json.load(urllib.request.urlopen(q,timeout=20))['puzzles']
        except Exception as e: print('lichess',theme,e);return []
    for th in ('mateIn5','mateIn4'): # one request at a time: lichess asks for no parallel calls
        for p in get(th):
            g=chess.pgn.read_game(io.StringIO(p['game']['pgn']));b=g.board()
            for i,m in enumerate(g.mainline_moves()):
                if i>p['puzzle']['initialPly']: break
                b.push(m)
            C.append(dict(id='lichess-'+p['puzzle']['id'],fen=b.fen(),moves=p['puzzle']['solution'],credit=f"lichess.org/training/{p['puzzle']['id']} (rating {p['puzzle']['rating']})"))
        time.sleep(1)
out=[]
for c in C:
    if c['id'] in used or c['fen'] in fens: continue
    try: r=build(c['fen'],c['moves'],engine=False)
    except (SystemExit,Exception) as e:
        if not c['id'].startswith('lichess'): print('skip',c['id'],e)
        continue
    s=r['stats'];n=len(chess.Board(c['fen']).piece_map())
    # spectacle: sacrifices and long king walks read on a phone; quiet trades do not
    sc=s['sacs']*3+4*s['queen_sac']+2.5*s['double']+5*s['castle']+4*s['promo']+min(s['king_walk'],8)*.9+s['checks']*.5+s['forced']*.4+min(r['length'],8)*.5+(2 if n>=14 else 0)+(3 if c.get('title') else 0)+random.random()
    if r['length']<3: continue
    out.append(dict(c,score=round(sc,1),stats=s,length=r['length'],san=[d['san'] for d in r['moves']]))
out.sort(key=lambda c:-c['score']);POOL.write_text(json.dumps(out))
for c in out[:a.count]: print(f"{c['id']}  score {c['score']}  mate in {c['length']}  {c.get('title') or c.get('credit')}\n   {c['fen']}\n   {' '.join(c['san'])}\n   {c['stats']}")
print(len(out),'candidates; write one with --use ID')
