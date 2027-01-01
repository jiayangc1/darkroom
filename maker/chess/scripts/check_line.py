"""check_line.py --fen FEN --moves "Qxh7+ Kxh7 ..." (SAN or UCI) -o line.json
Proves the line: legal, ends in mate, engine agrees it is a forced mate; adds rays, mate net, sacrifices for the renderer."""
import argparse,json,chess,chess.engine,os
from concurrent.futures import ThreadPoolExecutor
from common import stockfish
def parse(b,s):
    try: return b.parse_san(s)
    except ValueError: return b.parse_uci(s)
def analyse(b,t,root=None):
    e=chess.engine.SimpleEngine.popen_uci(stockfish());e.configure({'Threads':1,'Hash':64})
    try: return e.analyse(b,chess.engine.Limit(time=t,mate=None),root_moves=root)['score']
    finally: e.quit()
def ray(b,frm,to):
    n=chess.square_name
    if b.piece_type_at(frm)!=chess.KNIGHT: return [n(frm),n(to)]
    fx,fy,tx,ty=chess.square_file(frm),chess.square_rank(frm),chess.square_file(to),chess.square_rank(to)
    return [n(frm),n(chess.square(fx,ty) if abs(ty-fy)==2 else chess.square(tx,fy)),n(to)] # long leg first
VAL={1:1,2:3,3:3,4:5,5:9,6:0}
def build(fen,moves,secs=5,engine=True):
    b=chess.Board(fen)
    if not b.is_valid(): raise SystemExit(f'illegal position: {b.status()!r}')
    A=b.turn;L=[];boards=[]
    for s in moves:
        m=parse(b,s);boards.append((b.copy(),m));mv=b.piece_at(m.from_square);cap=b.piece_at(m.to_square);ep=b.is_en_passant(m)
        d=dict(san=b.san(m),uci=m.uci(),side='A' if b.turn==A else 'D',only=b.legal_moves.count()==1,piece=mv.symbol().lower(),capture=bool(cap) or ep)
        if ep: d['ep']=chess.square_name(chess.square(chess.square_file(m.to_square),chess.square_rank(m.from_square)))
        if b.is_castling(m): r=chess.square_rank(m.from_square);k=m.to_square>m.from_square;d['castle']=[chess.square_name(chess.square(7 if k else 0,r)),chess.square_name(chess.square(5 if k else 3,r))]
        if m.promotion: d['promo']=chess.piece_symbol(m.promotion)
        b.push(m)
        if b.is_check():
            K=b.king(b.turn);d['rays']=[ray(b,c,K) for c in sorted(b.checkers(),key=lambda c:c!=m.to_square)]
        L.append(d)
    if not b.is_checkmate(): raise SystemExit('REJECTED: the line does not end in checkmate')
    if len(L)%2==0: raise SystemExit('REJECTED: the side to move must deliver mate')
    K=b.king(b.turn);net=[]
    for s in chess.SquareSet(chess.BB_KING_ATTACKS[K]):
        p=b.piece_at(s)
        if p: continue
        c=b.copy();c.remove_piece_at(K)
        if c.is_attacked_by(A,s): net.append(chess.square_name(s))
    for i,d in enumerate(L):
        if d['side']=='A' and i+1<len(L): # offered material that is taken straight back
            r=L[i+1];t=chess.parse_square(d['uci'][2:4]);bd=boards[i][0];got=bd.piece_type_at(t)
            d['sac']=r['uci'][2:4]==d['uci'][2:4] and VAL[chess.PIECE_SYMBOLS.index(d['piece'])]>(VAL[got] if got else 0)
    problems=[]
    if engine:
        J=[(i,bb,m) for i,(bb,m) in enumerate(boards) if L[i]['side']=='A']
        with ThreadPoolExecutor(min(6,os.cpu_count() or 4)) as p: R=list(p.map(lambda j:(analyse(j[1],secs),analyse(j[1],secs,[j[2]])),J))
        for (i,bb,m),(best,played) in zip(J,R):
            left=(len(L)-i+1)//2;p=played.pov(A).mate();q=best.pov(A).mate();d=L[i];d['mate']=left;d['engine']=p
            if p is None or p<=0: problems.append(f"{d['san']}: engine finds no forced mate after this move ({played.pov(A)})")
            elif p>left: problems.append(f"{d['san']}: defender can hold out longer (mate in {p}, line shows {left})")
            elif q and q<p: d['faster']=q
    ks=[chess.parse_square(d['uci'][2:4]) for d in L if d['side']=='D' and d['piece']=='k'];k0=boards[0][0].king(not A);walk=sum(chess.square_distance(x,y) for x,y in zip([k0]+ks,ks))
    return dict(fen=fen,attacker='w' if A else 'b',moves=L,net=net,king=chess.square_name(K),length=(len(L)+1)//2,
        stats=dict(checks=sum(1 for d in L if d['side']=='A' and d.get('rays')),sacs=sum(bool(d.get('sac')) for d in L),queen_sac=any(d.get('sac') and d['piece']=='q' for d in L),double=any(len(d.get('rays',[]))>1 for d in L),forced=sum(d['only'] for d in L if d['side']=='D'),king_walk=walk,castle=any('castle' in d for d in L),promo=any('promo' in d for d in L)),problems=problems)
if __name__=='__main__':
    a=argparse.ArgumentParser();a.add_argument('--fen',required=True);a.add_argument('--moves',required=True);a.add_argument('-o',default='line.json');a.add_argument('--secs',type=float,default=5);a=a.parse_args()
    r=build(a.fen,a.moves.split(),a.secs);json.dump(r,open(a.o,'w'),indent=1)
    print(' '.join(d['san'] for d in r['moves']));print(r['stats'],'net',r['net'])
    for d in r['moves']:
        if d.get('faster'): print(f"note: before {d['san']} there was a faster mate in {d['faster']}")
    print('\n'.join('PROBLEM '+p for p in r['problems']) or f"VERIFIED forced mate in {r['length']}")
    raise SystemExit(1 if r['problems'] else 0)
