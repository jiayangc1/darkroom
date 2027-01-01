// Shared: every script is `node X.mjs JOB ...`; JOB holds script.mjs, audio/, build/, out/. Importing this moves into JOB.
import fs from 'fs'; import os from 'os'; import path from 'path'; import { spawn, execSync } from 'child_process'; import { pathToFileURL } from 'url';
import { Chess } from 'chess.js';
export { Chess };
// Paths and load come from the maker: CHESS_CACHE holds Stockfish, SF_PROCS and SF_THREADS fit it to the machine.
export const CACHE = process.env.CHESS_CACHE || path.join(os.homedir(), '.cache/chess-edit'), PROCS = +(process.env.SF_PROCS || 4), THREADS = +(process.env.SF_THREADS || 2);
export const openJob = async () => { const job = path.resolve(process.argv[2] ?? ''); if (!fs.existsSync(job + '/script.mjs')) { console.error('no script.mjs in ' + job); process.exit(1); } process.chdir(job); for (const d of ['audio', 'build', 'out']) fs.mkdirSync(d, { recursive: true }); return import(pathToFileURL(job + '/script.mjs')); };
export const play = (line) => { const g = new Chess(); for (const m of line.trim().split(/\s+/).filter(Boolean)) move(g, m, line); return g; };
export const move = (g, san, ctx = '') => { let mv; try { mv = g.move(san); } catch { throw Error(`illegal move ${san} ${ctx ? 'in "' + ctx + '"' : 'after ' + g.history().join(' ')}`); } if (mv.san !== san) throw Error(`script says ${san}, board says ${mv.san} after ${g.history().slice(0, -1).join(' ')}`); return mv; };
export const material = (g) => g.board().flat().filter(Boolean).reduce((a, p) => a + (p.color === 'w' ? 1 : -1) * { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }[p.type], 0);
const bin = () => { for (const d of [CACHE]) { const f = d + '/stockfish'; if (fs.existsSync(f)) { const b = fs.readdirSync(f).find((n) => n.startsWith('stockfish-')); if (b) return f + '/' + b; } } return execSync('command -v stockfish').toString().trim(); };
// Runs jobs [{fen, ms, pv}] over PROCS Stockfish processes x THREADS; resolves to [{cp, mate, depth, line:[uci]}...] per job, White's view.
export async function analyse(jobs) {
  const B = bin(), q = jobs.map((j, i) => [j, i]), res = [];
  await Promise.all(Array.from({ length: PROCS }, async () => {
    const p = spawn(B); let buf = '', hit; p.stdout.on('data', (d) => { buf += d; hit?.(); });
    const until = (re) => new Promise((r) => { hit = () => { if (re.test(buf)) { const b = buf; buf = ''; hit = null; r(b); } }; hit(); });
    p.stdin.write(`uci\nsetoption name Threads value ${THREADS}\nsetoption name Hash value 128\nisready\n`); await until(/readyok/);
    while (q.length) { const [j, i] = q.shift(), s = j.fen.split(' ')[1] === 'w' ? 1 : -1, L = {}; p.stdin.write(`setoption name MultiPV value ${j.pv ?? 1}\nposition fen ${j.fen}\ngo movetime ${j.ms}\n`); const b = await until(/bestmove/); for (const m of b.matchAll(/depth (\d+) .*?multipv (\d+) score (cp|mate) (-?\d+).*? pv (.+)/g)) L[m[2]] = { depth: +m[1], cp: m[3] === 'mate' ? s * (+m[4] > 0 ? 1 : -1) * 10000 : s * +m[4], mate: m[3] === 'mate' ? s * +m[4] : null, line: m[5].trim().split(' ') }; res[i] = Object.values(L); }
    p.stdin.write('quit\n');
  })); return res;
}
