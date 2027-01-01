"""game.py --want trap|bait|short|long|walk|hungry|soldier|puzzle|mate -o game.json [--id ID] : picks an unused game, proves it and grades every move.
`trap`, `bait`, `short` and `long` start from move 1 (references/traps.py); the others are forced mates (references/famous.json and lichess puzzles)."""
import argparse, io, json, math, pathlib, random, re, sys, time, urllib.request
import chess, chess.engine, chess.pgn
from common import history, stockfish
from check_line import VAL, build, ray

HERE = pathlib.Path(__file__).parent
sys.path.insert(0, str(HERE.parent / 'references'))
from traps import TRAPS  # noqa: E402

name = chess.square_name
win = lambda cp: 50 + 50 * (2 / (1 + math.exp(-.00368208 * max(-1500, min(1500, cp)))) - 1)  # lichess win chance
value = lambda b, s: VAL[b.piece_type_at(s) or 6]


def describe(b, m, side):
    """What the renderers need to know about one move, before it is played."""
    p, cap, ep = b.piece_at(m.from_square), b.piece_at(m.to_square), b.is_en_passant(m)
    d = dict(san=b.san(m), uci=m.uci(), side='A' if b.turn == side else 'D', color='w' if b.turn else 'b', piece=p.symbol().lower(), capture=bool(cap) or ep,
             only=b.legal_moves.count() == 1, dots=[name(x.to_square) for x in b.legal_moves if x.from_square == m.from_square])
    if cap: d['took'] = cap.symbol().lower()
    if ep: d['took'] = 'p'; d['ep'] = name(chess.square(chess.square_file(m.to_square), chess.square_rank(m.from_square)))
    if b.is_castling(m):
        r = chess.square_rank(m.from_square); k = m.to_square > m.from_square
        d['castle'] = [name(chess.square(7 if k else 0, r)), name(chess.square(5 if k else 3, r))]
    if m.promotion: d['promo'] = chess.piece_symbol(m.promotion)
    b.push(m)
    if b.is_check():
        K = b.king(b.turn); d['rays'] = [ray(b, c, K) for c in sorted(b.checkers(), key=lambda c: c != m.to_square)]
    # what the piece now attacks that is worth taking
    hit = [s for s in b.attacks(m.to_square) if (q := b.piece_at(s)) and q.color == b.turn and (value(b, s) > value(b, m.to_square) or q.piece_type == chess.KING or not b.attackers(b.turn, s))]
    d['hits'] = [name(s) for s in sorted(hit, key=lambda s: -(99 if b.piece_type_at(s) == chess.KING else value(b, s)))][:4]
    b.pop()
    return d


def grade(fen, sans, side, book, secs=.35):
    b = chess.Board(fen); L = []; rows = []
    e = chess.engine.SimpleEngine.popen_uci(stockfish()); e.configure({'Threads': 1, 'Hash': 64})
    try:
        for s in sans:
            m = b.parse_san(s) if not isinstance(s, chess.Move) else s
            info = e.analyse(b, chess.engine.Limit(time=secs), multipv=2)
            rows.append((b.turn, info[0]['score'], info[1]['score'] if len(info) > 1 else None, info[0]['pv'][0]))
            L.append(dict(describe(b, m, side), best=name(info[0]['pv'][0].from_square) + name(info[0]['pv'][0].to_square), bestsan=b.san(info[0]['pv'][0])))
            b.push(m)
        last = e.analyse(b, chess.engine.Limit(time=1)) if not b.is_game_over() else None
    finally: e.quit()
    num = lambda s, c: s.pov(c).score(mate_score=10000)
    after = [r[1] for r in rows[1:]] + [last['score'] if last else None]
    for i, (d, (turn, best, second, pv)) in enumerate(zip(L, rows)):
        mate = b.is_checkmate() and i == len(L) - 1
        now = 10000 if mate else num(after[i], turn)
        d['cp'] = (10000 if turn else -10000) if mate else num(after[i], chess.WHITE)
        if not mate and after[i].white().mate() is not None: d['m'] = after[i].white().mate()
        loss = max(0, win(num(best, turn)) - win(now)); gap = win(now) - win(num(second, turn)) if second else 0
        # offered material: what the reply takes, minus what this move took and what is taken straight back
        lost = VAL[' pnbrqk'.index(L[i + 1]['took'])] if i + 1 < len(L) and 'took' in L[i + 1] else 0
        got = VAL[' pnbrqk'.index(d['took'])] if 'took' in d else 0
        back = VAL[' pnbrqk'.index(L[i + 2]['took'])] if i + 2 < len(L) and 'took' in L[i + 2] and lost and L[i + 2]['uci'][2:4] == L[i + 1]['uci'][2:4] else 0
        d['sac'] = d['side'] == 'A' and lost - got - back >= 2 and now > -250
        d['loss'] = round(loss, 1)
        d['cls'] = ('mate' if mate else 'brilliant' if d['sac'] and loss < 12 else 'book' if i < book else 'forced' if d['only'] else 'great' if gap > 18 and loss < 2 and not d['capture'] else
                    'best' if loss < .6 or d['uci'] == pv.uci() else 'excellent' if loss < 2.5 else 'good' if loss < 5 else 'inaccuracy' if loss < 10 else 'mistake' if loss < 20 else 'blunder')
    return L, b, last


def finish(L, b, side, fen, **extra):
    start = chess.Board(fen); K = b.king(not side); net = []
    for s in chess.SquareSet(chess.BB_KING_ATTACKS[K]):
        c = b.copy(); c.remove_piece_at(K)
        if not b.piece_at(s) and c.is_attacked_by(side, s): net.append(name(s))
    at = {name(s): i for i, s in enumerate(start.piece_map())}; eats = {}; goes = {}  # follow each piece to find the one that does the work
    for d in L:
        f, t = d['uci'][:2], d['uci'][2:4]; k = at.pop(f); at[t] = k; d['who'] = k
        if 'castle' in d: at[d['castle'][1]] = at.pop(d['castle'][0])
        if d['side'] == 'A': goes[k] = goes.get(k, 0) + 1; eats[k] = eats.get(k, 0) + d['capture']
    ks = [start.king(not side)] + [chess.parse_square(d['uci'][2:4]) for d in L if d['side'] == 'D' and d['piece'] == 'k']
    busy = max(goes, key=lambda k: (eats[k], goes[k])); squares = [name(s) for s in start.piece_map()]
    acc = lambda c: round(sum(103.1668 * math.exp(-.04354 * d['loss']) - 3.1669 for d in L if d['color'] == c) / max(1, sum(d['color'] == c for d in L)), 1)
    stats = dict(plies=len(L), checks=sum('rays' in d for d in L if d['side'] == 'A'), sacs=sum(d['sac'] for d in L), queen_sac=any(d['sac'] and d['piece'] == 'q' for d in L), captures=sum(d['capture'] for d in L if d['side'] == 'A'),
                 king_walk=sum(chess.square_distance(x, y) for x, y in zip(ks, ks[1:])), king_squares=len(set(ks)), castle=any('castle' in d for d in L[-1:]), promo=any('promo' in d for d in L if d['side'] == 'A'), pieces=len(start.piece_map()),
                 hero_captures=eats[busy], hero_moves=goes[busy], accuracy=dict(w=min(100, acc('w')), b=min(100, acc('b'))))
    return dict(fen=fen, attacker='w' if side else 'b', moves=L, net=net, king=name(K), mate=b.is_checkmate(), hero=squares[busy], stats=stats, **extra)


def trap(t):
    b = chess.Board(); sans = t['moves'].split(); side = t['win'] == 'w'
    L, b, last = grade(chess.STARTING_FEN, sans, side, t['book'])
    if not b.is_checkmate():
        cp = last['score'].pov(side).score(mate_score=10000)
        if cp < 250: raise ValueError(f'the trap only wins {cp / 100:+.1f}')
    # the bite: the other side's worst move after theory
    D = [i for i, d in enumerate(L) if d['side'] == 'D' and i >= min(3, t['book'] - 1)] or [i for i, d in enumerate(L) if d['side'] == 'D']
    bite = max(D, key=lambda i: (L[i]['loss'] if i + 1 < len(L) else 0))
    c = chess.Board()
    for s in sans[:bite + 1]: c.push_san(s)
    return finish(L, b, side, chess.STARTING_FEN, cover_fen=c.fen(), id='trap-' + t['id'], name=t['name'], hook=t['hook'], bite=bite, title=re.sub(r"\w+('\w+)?", lambda w: w[0].capitalize(), t['name']), credit=None, length=(len(L) + 1) // 2)


def puzzles(themes):
    out = []
    for th in themes:  # one request at a time: lichess asks for no parallel calls
        try: P = json.load(urllib.request.urlopen(urllib.request.Request(f'https://lichess.org/api/puzzle/batch/{th}?nb=40', headers={'User-Agent': 'chess-edit/1.0'}), timeout=20))['puzzles']
        except Exception as x: print('lichess', th, x); continue
        for p in P:
            g = chess.pgn.read_game(io.StringIO(p['game']['pgn'])); b = g.board()
            for i, m in enumerate(g.mainline_moves()):
                if i > p['puzzle']['initialPly']: break
                b.push(m)
            out.append(dict(id='lichess-' + p['puzzle']['id'], fen=b.fen(), moves=p['puzzle']['solution'], rating=p['puzzle']['rating'], plays=p['puzzle']['plays'], credit=f"https://lichess.org/training/{p['puzzle']['id']}"))
        time.sleep(1)
    return out


WANT = {  # lichess themes to look in, lengths in plies, and what makes a position good for this format (None = not suitable)
    'walk': (['mateIn5', 'mateIn4', 'exposedKing'], (7, 17), lambda s, c: s['king_walk'] + 2 * s['queen_sac'] + s['sacs'] if s['king_squares'] >= 4 else None),
    'hungry': (['mateIn5', 'mateIn4', 'mateIn3'], (5, 19), lambda s, c: s['hero_captures'] * 3 + s['hero_moves'] + s['checks'] * .3 if s['hero_captures'] >= 2 else None),
    'soldier': (['underPromotion', 'promotion', 'mateIn4', 'endgame'], (5, 11), lambda s, c: 6 * s['promo'] + max(0, 14 - s['pieces']) * .6 + s['sacs'] if s['pieces'] <= 16 else None),
    'puzzle': (['mateIn2', 'mateIn3', 'smotheredMate'], (3, 5), lambda s, c: 3 * s['queen_sac'] + 2 * s['sacs'] + max(0, c.get('rating', 1500) - 1300) / 200),
    'mate': (['mateIn4', 'mateIn5', 'mateIn3'], (5, 11), lambda s, c: 4 * s['queen_sac'] + 3 * s['sacs'] + .5 * s['checks'] + 4 * s['castle'] + 3 * s['promo']),
}


def light(c):
    """Stats without the engine, to rank candidates quickly."""
    b = chess.Board(c['fen']); side = b.turn; L = []
    for s in c['moves']:
        try: m = b.parse_san(s)
        except ValueError: m = b.parse_uci(s)
        L.append(dict(describe(b, m, side), loss=0, sac=False)); b.push(m)
    if not b.is_checkmate() or len(L) % 2 == 0: raise ValueError('does not end in mate')
    for i, d in enumerate(L[:-1]):
        if d['side'] == 'A' and L[i + 1]['uci'][2:4] == d['uci'][2:4]: d['sac'] = VAL[' pnbrqk'.index(d['piece'])] > VAL[' pnbrqk'.index(d.get('took', ' '))] if 'took' in d else True
    return finish(L, b, side, c['fen'])['stats']


def forced(c):
    line = build(c['fen'], c['moves'], 3)  # raises unless it is mate
    if line['problems']: raise ValueError(line['problems'][0])
    b = chess.Board(c['fen']); side = b.turn
    L, b, _ = grade(c['fen'], [d['san'] for d in line['moves']], side, 0, .2)
    for d in L:  # build() proved every one of these moves with a longer search than the grading gets
        if d['side'] == 'A' and d['cls'] in ('inaccuracy', 'mistake', 'blunder', 'good'): d['cls'] = 'best'
    return finish(L, b, side, c['fen'], id=c['id'], title=c.get('title'), credit=c.get('credit'), rating=c.get('rating'), length=(len(L) + 1) // 2)


if __name__ == '__main__':
    a = argparse.ArgumentParser(); a.add_argument('--want', default='trap'); a.add_argument('--id'); a.add_argument('-o', default='game.json'); a.add_argument('--tries', type=int, default=6); a.add_argument('--mate-only', action='store_true'); a = a.parse_args()
    H = history(); used = {h.get('position'): i for i, h in enumerate(H)}; recent = {k for k, i in used.items() if i >= len(H) - 20}
    if a.want in ('trap', 'bait', 'short', 'long'):
        fits = {'trap': lambda n: n <= 24, 'bait': lambda n: 8 <= n <= 16, 'short': lambda n: n <= 16, 'long': lambda n: n >= 15}[a.want]
        C = [t for t in TRAPS if (t['id'] == a.id if a.id else fits(len(t['moves'].split())) and (not a.mate_only or t['moves'].endswith('#')) and 'trap-' + t['id'] not in recent)]
        random.shuffle(C); C.sort(key=lambda t: used.get('trap-' + t['id'], -1)); make = trap
    else:
        themes, (lo, hi), score = WANT[a.want]; C = []
        known = [dict(g, moves=g['moves'].split()) for g in json.loads((HERE.parent / 'references/famous.json').read_text())]
        for c in known + puzzles(themes):
            if c['id'] in used or (a.id and c['id'] != a.id) or not lo <= len(c['moves']) <= hi: continue
            try: v = score(light(c), c)
            except Exception: continue
            if v is not None: C.append(dict(c, score=v + random.random() * 3))
        C.sort(key=lambda c: -c['score']); make = forced
    print(len(C), 'candidates')
    for c in C[:a.tries]:
        try: g = make(c)
        except (Exception, SystemExit) as x: print('skip', c['id'], x); continue
        json.dump(g, open(a.o, 'w'), indent=1, ensure_ascii=False)
        print(g['id'], ' '.join(d['san'] + {'brilliant': '!!', 'great': '!', 'mistake': '?', 'blunder': '??', 'inaccuracy': '?!'}.get(d['cls'], '') for d in g['moves'])); print(g['stats'], 'bite', g.get('bite')); break
    else: raise SystemExit(f'No usable position for "{a.want}"')
