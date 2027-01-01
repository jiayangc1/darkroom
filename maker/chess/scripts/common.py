# Paths come from the maker: CHESS_STATE holds history.json and candidates.json for one run, CHESS_SFX the private sound effects.
import json,os,glob,shutil,pathlib
CACHE=pathlib.Path(os.environ.get('CHESS_CACHE') or pathlib.Path.home()/'.cache/chess-edit'); STATE=pathlib.Path(os.environ.get('CHESS_STATE') or pathlib.Path.home()/'.claude/chess-edit'); HIST=STATE/'history.json'
SFX=pathlib.Path(os.environ.get('CHESS_SFX') or CACHE/'sfx')
def stockfish():
    p=shutil.which('stockfish') or next((f for f in glob.glob(str(CACHE/'stockfish/stockfish-*')) if os.access(f,os.X_OK)),None)
    if not p: raise SystemExit('Stockfish missing: run maker/linux/setup.sh')
    return p
def history(): return json.loads(HIST.read_text()) if HIST.exists() else []
