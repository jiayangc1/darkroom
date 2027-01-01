"""mix.py JOB : sound for the formats. Cuts the song per edit.json, follows its volume and filter curve, adds the listed effects, writes mix.wav and eq.json."""
import io, json, os, pathlib, subprocess, sys
import numpy as np, soundfile as sf
from common import SFX
J = pathlib.Path(sys.argv[1]); E = json.load(open(J / 'edit.json')); B, O = E['B'], E['O']; SR = 48000; DUR = E['T']['end'] * B; N = int(DUR * SR)


def load(p): return sf.read(io.BytesIO(subprocess.run(['ffmpeg', '-v', 'error', '-i', str(p), '-ac', '2', '-ar', str(SR), '-f', 'wav', '-'], capture_output=True, check=True).stdout))[0]


src = load(J / 'song.wav'); mu = np.zeros((N + SR, 2)); pre = .012
for vb, sb, n in E['song']['lay']:  # short equal-power crossfade on every splice, always on the beat grid
    a = int((O + sb * B - pre) * SR); e = int((O + (sb + n) * B + pre) * SR); pad = max(0, -a); s = np.vstack([np.zeros((pad, 2)), src[max(0, a):e]]); i = int(2 * pre * SR)
    if len(s) < 4 * i: continue
    s = s.copy(); s[:i] *= np.sin(np.linspace(0, np.pi / 2, i))[:, None]; s[-i:] *= np.cos(np.linspace(0, np.pi / 2, i))[:, None]; o = int((vb * B - pre) * SR)
    if o < 0: s = s[-o:]; o = 0
    s = s[:len(mu) - o]; mu[o:o + len(s)] += s
mu = mu[:N]; mu /= max(1e-6, np.abs(mu).max())


def lowpass(y, hz): F = np.fft.rfft(y, axis=0); f = np.fft.rfftfreq(len(y), 1 / SR); return np.fft.irfft(F / np.sqrt(1 + (f / hz) ** 6)[:, None], len(y), axis=0)


gain = np.ones(N); wet = np.zeros(N); low = None
for b0, b1, g, muffled in E['song'].get('mix', []):  # volume and "next room" filter between two beats
    i, j = int(b0 * B * SR), min(N, int(b1 * B * SR)); gain[i:j] = g; wet[i:j] = muffled
k = int(.012 * SR); soft = lambda v: np.convolve(np.pad(v, (k, k), 'edge'), np.ones(2 * k + 1) / (2 * k + 1), 'valid')
if wet.any(): low = lowpass(mu, 420); w = soft(wet)[:, None]; mu = mu * (1 - w) + low * w * 1.5
mu *= soft(gain)[:, None]
S = {x.stem: load(x) for x in SFX.glob('[!.]*.mp3')}; fx = np.zeros((N, 2)); duck = np.ones(N)
for s in E['sound']:
    y = S[s['k']]; end = s.get('end')
    if not end: e = np.abs(y).max(1); y = y[max(0, int(np.argmax(e > e.max() * .25)) - 96):]
    rate = s.get('rate', 1)
    if end: rate = len(y) / SR / max(.3, s['len'] * B)  # a riser stretched to end on its beat
    if rate != 1: i = np.arange(0, len(y) - 1, rate); y = np.stack([np.interp(i, np.arange(len(y)), y[:, c]) for c in (0, 1)], 1)
    if s.get('dur'): y = y[:int(s['dur'] * SR)].copy(); j = min(len(y), int(.08 * SR)); y[-j:] *= np.linspace(1, 0, j)[:, None]
    y = y / np.abs(y).max() * s['g']; a = int(s['b'] * B * SR) - (len(y) if end else 0)
    if a < 0: y = y[-a:]; a = 0
    y = y[:max(0, N - a)]; fx[a:a + len(y)] += y
    if s['g'] >= .35 and not end: j = min(int(.14 * SR), N - a); duck[a:a + j] = np.minimum(duck[a:a + j], np.linspace(.78, 1, j)) if j > 0 else 1
y = mu * .8 * duck[:, None] + fx * .9; j = int(min(.9, DUR / 6) * SR); y[-j:] *= np.cos(np.linspace(0, np.pi / 2, j))[:, None]
# the same loudness for every format, however quiet its first half is
rms = np.sqrt((y ** 2).mean(1)); loud = np.sqrt(np.convolve(rms ** 2, np.ones(SR // 2) / (SR // 2), 'same')).max(); y *= .36 / max(loud, 1e-4)
sf.write(J / 'raw.wav', y, SR, subtype='FLOAT')
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(J / 'raw.wav'), '-af', 'aresample=192000,alimiter=limit=0.8:attack=2:release=60:level=false,aresample=48000', '-c:a', 'pcm_s24le', str(J / 'mix.wav')], check=True); os.remove(J / 'raw.wav')
(J / 'eq.json').write_text('[]'); print(f'audio ok {DUR:.2f}s')
