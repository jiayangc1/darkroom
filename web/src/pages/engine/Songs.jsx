import { useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { api, errorText } from '../../api.js';
import { ago } from '../../format.js';
import { useEngine } from '../../engine.js';
import Switch from '../../components/engine/Switch.jsx';

const KINDS = {
  phonk: { label: 'For chess edits', show: 'chess', topUp: 'When fewer than 10 unused songs are left and the show is on, Claude suggests well-known phonk tracks and the usable ones are added.' },
  background: { label: 'For lessons', show: 'opening', topUp: 'When fewer than 4 tracks are left and the show is on, Claude suggests calm instrumentals.' },
};
const STATUS = { new: ['Checking', 'text-safelight'], ready: ['Ready', 'text-fixer'], rejected: ['Not usable', 'text-stopbath'] };

export default function Songs() {
  const { data, error, reload } = useEngine('/songs', 6000);
  const shows = useEngine('/shows');
  const [kind, setKind] = useState('phonk');
  const [text, setText] = useState('');
  const [note, setNote] = useState(null);
  const [failed, setFailed] = useState(null);

  const run = async (fn) => {
    setFailed(null);
    setNote(null);
    try {
      await fn();
      await reload();
    } catch (e) {
      setFailed(errorText(e));
    }
  };
  const add = (e) => {
    e.preventDefault();
    run(async () => {
      const r = (await api.post('/engine/songs', { songs: text, kind })).data;
      setText('');
      setNote(`Added ${r.added}${r.skipped ? `, ${r.skipped} already listed` : ''}`);
    });
  };
  const remove = (s) => window.confirm(`Remove ${s.title || s.query}?`) && run(() => api.delete(`/engine/songs/${s.id}`));
  const songs = (data?.songs || []).filter((s) => s.kind === kind);
  const ready = songs.filter((s) => s.status === 'ready');
  const unused = ready.filter((s) => !s.lastUsedAt).length;
  const show = shows.data?.shows.find((s) => s.type === KINDS[kind].show);

  return (
    <div>
      <h1 className="h-display text-5xl">Songs</h1>
      <p className="mt-3 text-dim">{kind === 'phonk' ? 'These come from 55GMS music.' : 'Your own licensed tracks, or anything you add from 55GMS music.'}</p>
      <div className="mt-6 flex gap-2">
        {Object.entries(KINDS).map(([k, v]) => <button key={k} type="button" aria-pressed={k === kind} onClick={() => setKind(k)} className={`btn ${k === kind ? 'border-safelight text-safelight' : 'text-dim'}`}>{v.label}</button>)}
      </div>
      <p className="mt-4 text-dim">
        {!data ? ' ' : kind === 'phonk'
          ? `${unused} unused and ready. Each edit uses a new one; after that, songs come back once ${data.reuseDays} days have passed.`
          : `${ready.length} ready. Each lesson plays two of them quietly under the voice, taking turns. Pick instrumentals.`}
      </p>

      <form onSubmit={add} className="mt-8">
        <label className="block text-sm">
          <span className="mb-1.5 block">Add songs, one per line</span>
          <textarea className="field min-h-24" placeholder={'Artist - Title\nhttps://music.youtube.com/watch?v=…'} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <div className="mt-3 flex items-center gap-4">
          <button className="btn btn-primary" disabled={!text.trim()}>Add songs</button>
          <span role="status" className="text-sm text-fixer">{note}</span>
        </div>
      </form>
      {(failed || error || shows.error) && <p role="alert" className="mt-3 text-sm text-stopbath">{failed || error || shows.error}</p>}

      {show && (
        <div className="mt-6 border-y border-seam">
          <Switch
            checked={Boolean(show.settings.topUp)} label="Find more for me" hint={KINDS[kind].topUp}
            onChange={(v) => run(async () => {
              await api.patch(`/engine/shows/${show.id}`, { settings: { topUp: v } });
              await shows.reload();
            })}
          />
        </div>
      )}

      <ul className="mt-6 divide-y divide-seam">
        {songs.map((s) => (
          <li key={s.id} className="flex items-center gap-4 py-3">
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{s.title || s.query}</div>
              <div className="truncate text-sm text-dim">
                {s.status === 'rejected' ? s.reason : [s.artist, s.info?.bpm && `${s.info.bpm} BPM`, s.source === 'auto' && 'suggested by Claude'].filter(Boolean).join(', ')}
              </div>
            </div>
            <div className="shrink-0 text-right text-sm">
              <div className={STATUS[s.status][1]}>{STATUS[s.status][0]}</div>
              {s.lastUsedAt && <div className="text-dim">Used {ago(s.lastUsedAt)}</div>}
            </div>
            {s.status === 'rejected' && <button className="btn !px-2" aria-label={`Check ${s.title || s.query} again`} title="Check again" onClick={() => run(() => api.post(`/engine/songs/${s.id}/recheck`))}><RotateCcw size={14} /></button>}
            <button className="btn btn-danger !px-2" aria-label={`Remove ${s.title || s.query}`} title="Remove" onClick={() => remove(s)}><Trash2 size={14} /></button>
          </li>
        ))}
      </ul>
      {data && !songs.length && <p className="mt-6 text-dim">No songs yet. Add a few above to get started.</p>}
    </div>
  );
}
