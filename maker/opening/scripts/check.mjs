// node check.mjs JOB : validates script.mjs (legality, exact notation, spoken words vs board, structure, caption length), then prints eval and material for every position shown -> build/evals.json.
import fs from 'fs'; import { Chess, play, move, material, analyse } from './common.mjs'; import { parse, video } from './parse.mjs';
const F = 'build/evals.json', ev = fs.existsSync(F) ? JSON.parse(fs.readFileSync(F)) : {}, bad = [], warn = [], rows = []; let chars = 0;
const see = (c, label, g) => { rows.push([c, label, g.fen(), material(g)]); };
for (const k of ['slug', 'name', 'title', 'main', 'side', 'recap', 'end', 'thumb', 'youtube']) if (!video[k]) bad.push(`video.${k} missing`);
const CH = parse(), run = (c, pos, line) => { try { const g = play(pos); for (const m of line.split(' ')) { move(g, m); see(c, m, g); } return g; } catch (e) { bad.push(`${c}: ${e.message}`); } };
run('card', '', video.main); let rp = ''; for (const [i, r] of video.recap.entries()) { rp = r.pos ?? rp; run('recap ' + (i + 1), rp, r.line); rp = (rp + ' ' + r.line).trim(); if (r.text.length > 25) warn.push(`recap ${i + 1} text over 25 characters`); }
if (CH[0].title || !CH[0].cues.some((q) => q.cmd === 'card')) bad.push('first chapter must have title null and contain <card>');
if (!CH.some((c) => c.cues.some((q) => q.cmd.startsWith('quiz')))) warn.push('no <quiz> anywhere');
for (let i = 1; i <= video.recap.length; i++) if (!CH.at(-1).cues.some((q) => q.cmd === 'rc ' + i)) bad.push(`last chapter needs <rc ${i}>`);
if (!CH.at(-1).cues.some((q) => q.cmd === 'end')) bad.push('last chapter needs <end>'); if (video.recap.length > 4) bad.push('recap fits 4 items at most');
for (const c of CH) {
  chars += c.spoken.length; try { let g = play(c.pos); see(c.id, 'start', g); for (const { cmd } of c.cues) { const [k, ...r] = cmd.split(' '); if (k === 'pos') { g = play(r.join(' ')); see(c.id, '<reset>', g); } else if (k === 'mv') { move(g, r[0]); see(c.id, r[0], g); } else if (!['ar', 'sq', 'col', 'sad', 'clr', 'zm', 'boom', 'quiz', 'rc', 'card', 'end'].includes(k)) bad.push(`${c.id}: unknown cue <${cmd}>`); } } catch (e) { bad.push(`${c.id}: ${e.message}`); }
  for (const p of c.phrases) { const s = p.map((w) => w.t).join(' '); if (s.length > 62) warn.push(`${c.id}: caption over 62 characters, add a "/": ${s}`); for (const w of p) if (w.san && w.said) { if (/check/i.test(w.said) && !/[+#]/.test(w.san)) bad.push(`${c.id}: says "${w.said}" but ${w.san} is not check`); if (/takes/i.test(w.said) && !w.san.includes('x')) bad.push(`${c.id}: says "${w.said}" but ${w.san} captures nothing`); } }
}
if (bad.length) { console.log('ERRORS\n- ' + bad.join('\n- ')); process.exit(1); }
const live = [...new Set(rows.map((r) => r[2]))].filter((f) => !(f in ev)), go = []; for (const f of live) { const g = new Chess(f); if (g.isCheckmate()) ev[f] = g.turn() === 'w' ? -10000 : 10000; else if (g.isGameOver()) ev[f] = 0; else go.push(f); }
const r = await analyse(go.map((fen) => ({ fen, ms: 2500 }))); go.forEach((f, i) => (ev[f] = r[i][0].cp)); fs.writeFileSync(F, JSON.stringify(ev, null, 1));
let last; for (const [c, l, f, m] of rows) { if (c !== last) process.stdout.write(`\n${(last = c)}: `); process.stdout.write(`${l} ${Math.abs(ev[f]) >= 10000 ? 'M' : (ev[f] / 100).toFixed(1)}${m ? ` (${m > 0 ? '+' : ''}${m})` : ''}  `); }
console.log(`\n\nmove eval (material), White's view. ${go.length} new positions. ${chars} characters to voice, roughly ${Math.round(chars / 15 + CH.length * 2.3 + 13)}s of video.`); if (warn.length) console.log('WARNINGS\n- ' + warn.join('\n- '));
