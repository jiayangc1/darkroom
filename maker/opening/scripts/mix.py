# python mix.py JOB : voice, ducked music (audio/music*.mp3, looped in order) and effects -> build/mix.wav
import glob, json, os, subprocess, sys, numpy as np, soundfile as sf
SFX = os.environ['CHESS_SFX']; os.chdir(sys.argv[1])
R = 48000; T = json.load(open('build/timeline.json')); N = int(T['total'] * R)
def load(f): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-f', 'f32le', '-ac', '2', '-ar', str(R), '-'], capture_output=True, check=True).stdout, np.float32).reshape(-1, 2).copy()
def add(buf, a, t, g=1):
    i = int(t * R); a = a[max(0, -i):]; i = max(0, i); n = min(len(a), len(buf) - i)
    if n > 0: buf[i:i + n] += a[:n] * g
def fade(a, i=.005, o=.02):
    a = a.copy(); n, m = int(i * R), int(o * R); a[:n] *= np.linspace(0, 1, n)[:, None]; a[-m:] *= np.linspace(1, 0, m)[:, None]; return a
def level(a, db): # scale so the louder half of 50 ms blocks averages db RMS
    e = (a[:len(a) // 2400 * 2400].reshape(-1, 4800) ** 2).mean(1); e = e[e >= np.median(e)].mean(); return a * (10 ** (db / 20) / np.sqrt(e)) if e > 1e-9 else a
voice, music, fx = (np.zeros((N, 2), np.float32) for _ in range(3)); cache = {}
for v in T['voice']:
    a = cache.get(v['id']); a = cache[v['id']] = level(load(f"audio/{v['id']}.mp3"), -17.2) if a is None else a; add(voice, fade(a[int(v['from'] * R):int(v['to'] * R)]), v['t'])
tracks = [level(load(f), -8.6) for f in sorted(glob.glob('audio/music*'))]; t = 0; X = 3; n = 0
if not tracks: print('WARNING: no audio/music* file, the video will have no music')
while tracks and t < T['total']:
    m = tracks[n % len(tracks)]; n += 1; add(music, fade(m, .02 if t == 0 else X, X), t); t += len(m) / R - X
# duck music under speech
env = np.abs(voice).max(1); hop = 480; e = env[:N // hop * hop].reshape(-1, hop).max(1) > .02; k = np.ones(45); act = np.convolve(e, k, 'same') > 0
g = np.where(act, .085, .2).astype(float)
for z in T['quiz']: g[int(z['t'] * 100):int((z['t'] + z['d']) * 100)] = .17
g = np.convolve(np.pad(g, 25, 'edge'), np.ones(51) / 51, 'valid'); music *= np.interp(np.arange(N) / hop, np.arange(len(g)), g)[:, None].astype(np.float32)
music[-4 * R:] *= np.linspace(1, 0, 4 * R)[:, None] ** 1.5
S = {k: load(f'{SFX}/{k}.mp3') for k in ['place', 'place2', 'swipe', 'swipe2', 'boom', 'glass2', 'riser']}
S = {k: a[np.argmax(np.abs(a).max(1) > .04 * np.abs(a).max()):] / np.abs(a).max() for k, a in S.items()}
cut = lambda a, s: fade(a[:int(s * R)], .001, min(.15, s / 2))
def tone(f, d, a=.3): u = np.arange(int(d * R)) / R; return np.repeat((a * np.sin(2 * np.pi * f * u) * np.exp(-u * 9))[:, None], 2, 1).astype(np.float32)
for s in T['sfx']:
    k, q = s['k'], .55 if s.get('q') else 1; land = s['t'] + .27
    if k in ('move', 'cap', 'check'): add(fx, cut(S['place'], .5), land, .30 * q)
    if k == 'cap': add(fx, cut(S['glass2'], .35), land, .12 * q)
    if k == 'check': add(fx, tone(880, .5), land, .22); add(fx, tone(1318, .5), land + .07, .18)
    if k == 'boom': add(fx, cut(S['boom'], 2), s['t'] + .07, .34)
    if k == 'swipe': add(fx, S['swipe'], s['t'], .32); add(fx, S['swipe2'], s['t'] + 1.45, .22)
    if k == 'rewind': add(fx, S['swipe2'], s['t'], .2)
for z in T['quiz']:
    for i in range(int(round(z['d']))): add(fx, tone(660 if i % 2 else 990, .12, .5), z['t'] + i * z['d'] / 5, .35)
    add(fx, S['riser'][:int(1.4 * R)] * np.linspace(0, 1, int(1.4 * R))[:, None], z['t'] + z['d'] - 1.3, .25)
mix = voice + music + fx; peak = np.abs(mix).max(); sf.write('build/mix.wav', mix, R, 'FLOAT')
db = lambda a: 20 * np.log10(np.sqrt((a[env > .05] ** 2).mean()) + 1e-9); print(f'speech-time RMS voice {db(voice):.1f} music {db(music):.1f} fx {db(fx):.1f} peak {peak:.2f}')
