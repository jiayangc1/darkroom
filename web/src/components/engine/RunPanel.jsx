import { useState } from 'react';
import { Check, ExternalLink, Pencil, RefreshCw, RotateCcw, Send, SkipForward } from 'lucide-react';
import { api, errorText } from '../../api.js';
import { countdown, dayText, timeIn, WORKING } from '../../engine.js';
import StateTag from './StateTag.jsx';

const STEPS = [
  ['song', 'Song'], ['mate', 'Checkmate'], ['words', 'Words'], ['plan', 'Edit'], ['render', 'Render'], ['check', 'Check'], ['post', 'YouTube'],
];

/** Where each step stands. Render and YouTube come from the render queue and the post, the rest from the maker. */
function stepState(run, key) {
  if (key === 'render') {
    if (!run.render) return { state: 'waiting' };
    if (run.render.status === 'done' || run.render.status === 'expired') return { state: 'done', detail: 'Rendered on the Mac Studio' };
    if (['failed', 'canceled'].includes(run.render.status)) return { state: 'failed' };
    return { state: 'running', detail: run.render.status === 'queued' ? 'Waiting for the Mac Studio' : `${Math.round(run.render.progress * 100)}%`, progress: run.render.progress };
  }
  if (key === 'post') {
    const p = run.post?.state;
    if (!p) return run.state === 'rehearsed' ? { state: 'done', detail: 'Not uploaded, no channel connected' } : { state: 'waiting' };
    const text = { published: 'Public', scheduled: 'Uploaded, waiting for its time', private: 'Uploaded as private', removed: 'Removed', removing: 'Being removed' }[p];
    if (p === 'failed') return { state: 'failed', detail: run.post.error };
    return { state: text ? 'done' : 'running', detail: text || 'Uploading' };
  }
  const s = run.steps[key];
  if (!s) return { state: 'waiting' };
  return s.state === 'running' && run.state === 'failed' ? { state: 'failed' } : s;
}

function Steps({ run }) {
  return (
    <ol className="divide-y divide-seam border-y border-seam">
      {STEPS.map(([key, label]) => {
        const s = stepState(run, key);
        return (
          <li key={key} className="relative flex items-center gap-3 py-2.5 text-sm">
            <span className="grid h-4 w-4 shrink-0 place-items-center">
              {s.state === 'done' && <Check size={15} className="text-fixer" aria-label="Done" />}
              {s.state === 'running' && <span className="h-2 w-2 rounded-full bg-safelight motion-safe:animate-pulse" role="img" aria-label="In progress" />}
              {s.state === 'failed' && <span className="h-2 w-2 rounded-full bg-stopbath" role="img" aria-label="Failed" />}
              {s.state === 'waiting' && <span className="h-2 w-2 rounded-full border border-dim" role="img" aria-label="Not started" />}
            </span>
            <span className={`w-24 shrink-0 ${s.state === 'waiting' ? 'text-dim' : ''}`}>{label}</span>
            <span className="min-w-0 truncate text-dim" title={s.detail || ''}>{s.detail}</span>
            {s.progress > 0 && <span className="absolute inset-x-0 -bottom-px h-px origin-left bg-safelight transition-transform duration-1000" style={{ transform: `scaleX(${s.progress})` }} />}
          </li>
        );
      })}
    </ol>
  );
}

function Words({ run, onDone }) {
  const [title, setTitle] = useState(run.content.title);
  const [description, setDescription] = useState(run.content.description || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.patch(`/engine/runs/${run.id}/words`, { title, description });
      onDone(true);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };
  return (
    <form onSubmit={save} className="panel mt-5 space-y-4 p-4">
      <label className="block text-sm">
        <span className="mb-1.5 flex justify-between"><span>YouTube title</span><span className="text-dim">{title.length}/100</span></span>
        <input className="field" value={title} maxLength={100} required onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="block text-sm">
        <span className="mb-1.5 block">Description</span>
        <textarea className="field min-h-40" value={description} onChange={(e) => setDescription(e.target.value)} />
      </label>
      <p className="text-sm text-dim">This changes the words on YouTube. To change the words inside the video, remake it.</p>
      {error && <p role="alert" className="text-sm text-stopbath">{error}</p>}
      <div className="flex gap-2">
        <button className="btn btn-primary" disabled={busy}>Save words</button>
        <button type="button" className="btn" onClick={() => onDone(false)}>Cancel</button>
      </div>
    </form>
  );
}

const onYouTube = (run) => ['scheduled', 'private', 'uploaded'].includes(run.post?.state);
const CONFIRM = {
  skip: (run) => `Skip this video?${onYouTube(run) ? ' It will be deleted from YouTube.' : ''} Nothing else is made in its place.`,
  remake: (run) => `Make a different video for this slot?${onYouTube(run) ? ' This one will be deleted from YouTube.' : ' This one is thrown away.'}`,
};

/** One video, large: the picture, where it is, and everything you can do with it. */
export default function RunPanel({ run, timezone, onChange, heading: Heading = 'h1' }) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(false);
  const act = async (action) => {
    if (CONFIRM[action] && !window.confirm(CONFIRM[action](run))) return;
    setBusy(action);
    setError(null);
    try {
      await api.post(`/engine/runs/${run.id}/${action}`);
      await onChange();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };
  const c = run.content;
  const over = ['posted', 'skipped'].includes(run.state);
  const willPost = run.postAt && [...WORKING, 'scheduled'].includes(run.state);
  const approveLabel = run.postAt && new Date(run.postAt) > new Date() ? `Approve for ${timeIn(run.postAt, timezone)}` : 'Approve and post now';

  return (
    <article className="grid gap-8 md:grid-cols-[minmax(0,300px)_1fr] lg:grid-cols-[minmax(0,340px)_1fr] lg:gap-12">
      <div className="mx-auto w-full max-w-[300px] md:max-w-none">
        <div className="relative aspect-[9/16] overflow-hidden rounded-lg border border-seam bg-[#0d0706]">
          {run.videoUrl ? (
            <video key={run.videoUrl} className="develop h-full w-full object-cover" src={run.videoUrl} poster={run.posterUrl || undefined} controls playsInline preload="metadata" />
          ) : run.posterUrl ? (
            <img className="h-full w-full object-cover" src={run.posterUrl} alt={`Frame from ${c.title}`} />
          ) : (
            <div className="grid h-full place-items-center p-6 text-center text-sm text-dim">
              {WORKING.includes(run.state) ? 'The picture appears here once it has rendered.' : 'This video has no picture.'}
            </div>
          )}
        </div>
      </div>

      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-dim">
          <StateTag state={run.state} />
          <span>{run.kind === 'manual' ? 'Made on request, ' : ''}{dayText(run.day)}</span>
          {run.take > 1 && <span>Take {run.take}</span>}
        </div>
        <Heading className="h-display mt-4 text-5xl text-balance lg:text-6xl">{c.screenTitle || 'Choosing what to make'}</Heading>
        {c.title && <p className="mt-3 text-lg">{c.title}</p>}
        {c.line && <p className="mt-2 font-mono text-xs leading-relaxed text-dim">{c.line}</p>}
        {willPost && <p className="mt-4 text-safelight">Posts at {timeIn(run.postAt, timezone)}, {countdown(run.postAt)}</p>}

        {run.holdReason && <p className="mt-5 rounded-md border border-safelight/50 bg-safelight/10 p-4 text-sm">{run.holdReason}</p>}
        {run.error && <p className="mt-5 rounded-md border border-stopbath/50 p-4 text-sm text-stopbath">{run.error}</p>}
        {run.post?.blocked && <p className="mt-5 rounded-md border border-stopbath/50 p-4 text-sm text-stopbath">{run.post.blocked}</p>}

        <div className="mt-6 flex flex-wrap gap-2">
          {run.state === 'held' && run.videoUrl && <button className="btn btn-primary" disabled={!!busy} onClick={() => act('approve')}><Send size={14} /> {approveLabel}</button>}
          {run.state === 'failed' && <button className="btn btn-primary" disabled={!!busy} onClick={() => act('retry')}><RotateCcw size={14} /> Try again</button>}
          {c.title && run.state !== 'skipped' && <button className="btn" disabled={!!busy} onClick={() => setEditing((v) => !v)}><Pencil size={14} /> Edit words</button>}
          {run.state !== 'posted' && <button className="btn" disabled={!!busy} onClick={() => act('remake')}><RefreshCw size={14} className={busy === 'remake' ? 'animate-spin' : ''} /> Remake</button>}
          {!over && <button className="btn btn-danger" disabled={!!busy} onClick={() => act('skip')}><SkipForward size={14} /> Skip</button>}
          {run.post?.url && !['removed', 'removing'].includes(run.post.state) && <a className="btn" href={run.post.url} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Open on YouTube</a>}
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-stopbath">{error}</p>}
        {editing && <Words run={run} onDone={(saved) => { setEditing(false); if (saved) onChange(); }} />}

        <div className="mt-8"><Steps run={run} /></div>
      </div>
    </article>
  );
}
