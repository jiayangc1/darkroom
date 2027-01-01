import { openJob } from './common.mjs';
const mod = await openJob(); export const video = { side: 'w', ...mod.video }; const { chapters } = mod;
const N = { N: 'knight', B: 'bishop', R: 'rook', Q: 'queen', K: 'king' }, D = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
const sq = (s) => s[0].toUpperCase() + ' ' + D[+s[1]];
const speak = (san) => { const m = san.match(/^([NBRQK])?([a-h][1-8])$/); if (!m) throw Error('needs spoken form: ' + san); return (m[1] ? N[m[1]] + ' ' : '') + sq(m[2]); };
export function parse() {
  return chapters.map((c) => {
    let spoken = '', cues = [], phrases = [[]], pend = [];
    const src = c.text.replace(/\s+/g, ' ').trim();
    const re = /<([^>]+)>|\{(!?)([^}|]+)(?:\|([^}]+))?\}([.,?!:]*)|(\/)|([^\s<{/]+)/g; let m, style = null;
    while ((m = re.exec(src))) {
      if (m[1]) { pend.push(m[1]); continue; }
      if (m[6]) { phrases.push([]); continue; }
      let w;
      if (m[3]) {
        const san = m[3].replace(/!+$/, '');
        w = { san: m[2] ? san : null, said: m[4], t: m[3] + m[5].replace(/[.,]/g, ''), k: 'move', say: (m[4] ?? speak(san)) + m[5] };
        if (m[2]) pend.push('mv ' + san);
      } else {
        let t = m[7], open = t.match(/^[*~]/)?.[0]; if (open) style = open;
        w = { t: t.replace(/[*~]/g, ''), k: style === '*' ? 'gold' : style === '~' ? 'red' : 'n' }; w.say = w.t;
        if (/[*~]/.test(t.slice(open ? 1 : 0))) style = null;
      }
      if (spoken) spoken += ' ';
      w.a = spoken.length; spoken += w.say; w.b = spoken.length;
      for (const p of pend) cues.push({ cmd: p, at: w.a }); pend = [];
      phrases.at(-1).push(w);
    }
    if (pend.length) throw Error('dangling cue ' + pend);
    return { ...c, text: undefined, spoken, cues, phrases: phrases.filter((p) => p.length) };
  });
}
