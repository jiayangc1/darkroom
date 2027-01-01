// node tts.mjs JOB [--key FILE] [--draft] [ids...] : voice each chapter with character timestamps; unchanged chapters are skipped.
// --draft writes silent audio with estimated timing, so the whole video can be previewed before spending credits.
import fs from 'fs'; import { execFileSync } from 'child_process'; import { parse, video } from './parse.mjs';
const argv = process.argv.slice(3), draft = argv.includes('--draft'), ki = argv.indexOf('--key'), key = draft ? '' : (ki >= 0 ? fs.readFileSync(argv[ki + 1], 'utf8') : process.env.ELEVENLABS_API_KEY ?? '').trim(), only = argv.filter((a, i) => !a.startsWith('--') && (ki < 0 || i !== ki + 1));
if (!draft && !key) { console.error('no ElevenLabs key: pass --key FILE or set ELEVENLABS_API_KEY'); process.exit(1); }
const voice = video.voice ?? 'iP95p4xoKVk53GoZ742B', model = draft ? 'draft' : video.model ?? 'eleven_v4';
const todo = parse().filter((c) => !only.length || only.includes(c.id));
const one = async (c) => {
  const f = `audio/${c.id}.json`; if (fs.existsSync(f)) { const o = JSON.parse(fs.readFileSync(f)); if (o.text === c.spoken && o.voice === voice && o.model === model) return console.log(c.id, 'cached'); }
  if (draft) { if (fs.existsSync(f) && JSON.parse(fs.readFileSync(f)).text === c.spoken) return console.log(c.id, 'already voiced'); let t = 0; const ch = [...c.spoken], st = [], en = []; for (const q of ch) { st.push(t); t += /[.?!]/.test(q) ? .42 : /[,:]/.test(q) ? .24 : .058; en.push(t); } execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono', '-t', String(t + .2), `audio/${c.id}.mp3`]); fs.writeFileSync(f, JSON.stringify({ text: c.spoken, voice, model, chars: ch, s: st, e: en })); return console.log(c.id, 'draft', t.toFixed(1) + 's'); }
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}/with-timestamps?output_format=mp3_44100_128`, { method: 'POST', headers: { 'xi-api-key': key, 'content-type': 'application/json' }, body: JSON.stringify({ text: c.spoken, model_id: model, seed: 7, voice_settings: { stability: 0.5, similarity_boost: 0.75 } }) });
  if (!r.ok) { console.log(c.id, r.status, (await r.text()).slice(0, 400)); process.exitCode = 1; return; }
  const j = await r.json(), al = j.alignment;
  fs.writeFileSync(`audio/${c.id}.mp3`, Buffer.from(j.audio_base64, 'base64'));
  fs.writeFileSync(f, JSON.stringify({ text: c.spoken, voice, model, chars: al.characters, s: al.character_start_times_seconds, e: al.character_end_times_seconds }));
  console.log(c.id, 'ok', al.characters.join('') === c.spoken ? 'aligned' : 'ALIGN-MISMATCH', al.character_end_times_seconds.at(-1).toFixed(1) + 's', r.headers.get('character-cost'));
};
await Promise.all([0, 1, 2].map(async () => { while (todo.length) await one(todo.shift()); }));
