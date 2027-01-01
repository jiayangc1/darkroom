import { useState } from 'react';
import { Check, ExternalLink, Pencil, RefreshCw, RotateCcw, Send, SkipForward } from 'lucide-react';
import { api, errorText } from '../../api.js';
import { countdown, dayText, isWide, PLATFORM, timeIn, WORKING } from '../../engine.js';
import StateTag from './StateTag.jsx';

const STEPS = {
  chess: [['song', 'Song'], ['format', 'Style'], ['mate', 'Game'], ['words', 'Words'], ['plan', 'Edit'], ['render', 'Render'], ['check', 'Check']],
  opening: [
    ['opening', 'Opening'], ['research', 'Research'], ['script', 'Script'], ['voice', 'Voice'], ['music', 'Music'], ['plan', 'Timing'], ['render', 'Render'], ['check', 'Check'],
  ],
};

/** Where each making step stands. Render comes from the render queue, the rest from the maker. */
function stepState(run, key) {
  if (key === 'render') {
    if (!run.render) return { state: 'waiting' };
    if (run.render.status === 'done' || run.render.status === 'expired') return { state: 'done', detail: 'Rendered on the Mac Studio' };
    if (['failed', 'canceled'].includes(run.render.status)) return { state: 'failed' };
    return { state: 'running', detail: run.render.status === 'queued' ? 'Waiting for the Mac Studio' : `${Math.round(run.render.progress * 100)}%`, progress: run.render.progress };
  }
  const s = run.steps[key];
  if (!s) return { state: 'waiting' };
  return s.state === 'running' && run.state === 'failed' ? { state: 'failed' } : s;
}

/** One line per place it is going. */
function postState(post, timezone) {
  const at = post.publishAt && new Date(post.publishAt) > new Date() ? timeIn(post.publishAt, timezone) : null;
  switch (post.state) {
    case 'published': return { state: 'done', detail: 'Public' };
    case 'private': return { state: 'done', detail: 'Uploaded as private' };
    case 'inbox': return { state: 'ask', detail: 'In your TikTok app, ready for you to post' };
    case 'scheduled': return { state: 'done', detail: at ? `Uploaded, goes public at ${at}` : 'Uploaded, confirming it is public' };
    case 'failed': return { state: 'failed', detail: post.error };
    case 'removed': return { state: 'waiting', detail: 'Removed' };
    case 'removing': return { state: 'running', detail: 'Being removed' };
    default: return at && post.platform !== 'youtube' ? { state: 'waiting', detail: `Goes out at ${at}` } : { state: 'running', detail: 'Uploading' };
  }
}

const DOT = {
  running: 'bg-safelight motion-safe:animate-pulse', ask: 'bg-safelight', failed: 'bg-stopbath', waiting: 'border border-dim',
};
const SAID = { running: 'In progress', ask: 'Waiting for you', failed: 'Failed', waiting: 'Not started' };

function Row({ label, s, href }) {
  return (
    <li className="relative flex items-center gap-3 py-2.5 text-sm">
      <span className="grid h-4 w-4 shrink-0 place-items-center">
        {s.state === 'done' ? <Check size={15} className="text-fixer" aria-label="Done" /> : <span className={`h-2 w-2 rounded-full ${DOT[s.state]}`} role="img" aria-label={SAID[s.state]} />}
      </span>
      <span className={`w-24 shrink-0 ${s.state === 'waiting' ? 'text-dim' : ''}`}>{label}</span>
      <span className={`min-w-0 truncate ${s.state === 'failed' ? 'text-stopbath' : 'text-dim'}`} title={s.detail || ''}>{s.detail}</span>
      {href && <a className="ml-auto inline-flex shrink-0 items-center gap-1 text-safelight hover:underline" href={href} target="_blank" rel="noreferrer">Open <ExternalLink size={13} /></a>}
      {s.progress > 0 && <span className="absolute inset-x-0 -bottom-px h-px origin-left bg-safelight transition-transform duration-1000" style={{ transform: `scaleX(${s.progress})` }} />}
    </li>
  );
}

function Progress({ run }) {
  return (
    <div className="grid gap-x-10 gap-y-8 xl:grid-cols-2">
      <section>
        <h3 className="mb-2 text-sm text-dim">Making it</h3>
        <ol className="divide-y divide-seam border-y border-seam">{STEPS[run.show.type].map(([key, label]) => <Row key={key} label={label} s={stepState(run, key)} />)}</ol>
      </section>
      {run.posts.length > 0 && (
        <section>
          <h3 className="mb-2 text-sm text-dim">Posting it</h3>
          <ul className="divide-y divide-seam border-y border-seam">
            {run.posts.map((p) => <Row key={p.platform} label={PLATFORM[p.platform]} s={postState(p, run.timezone)} href={['removed', 'removing'].includes(p.state) ? null : p.url} />)}
          </ul>
        </section>
      )}
    </div>
  );
}

function Words({ run, onDone }) {
  const [title, setTitle] = useState(run.content.title);
  const [description, setDescription] = useState(run.content.description || '');
  const [captions, setCaptions] = useState(run.content.captions || {});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.patch(`/engine/runs/${run.id}/words`, { title, description, captions });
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
        <span className="mb-1.5 block">YouTube description</span>
        <textarea className="field min-h-40" value={description} onChange={(e) => setDescription(e.target.value)} />
      </label>
      {(isWide(run) ? [] : ['instagram', 'tiktok']).map((p) => (
        <label key={p} className="block text-sm">
          <span className="mb-1.5 block">{PLATFORM[p]} caption</span>
          <textarea className="field min-h-28" maxLength={2200} value={captions[p] || ''} placeholder="Empty: the YouTube title and description" onChange={(e) => setCaptions({ ...captions, [p]: e.target.value })} />
        </label>
      ))}
      <p className="text-sm text-dim">YouTube is updated even after posting. Instagram and TikTok only take their captions before they post. To change the words inside the video, remake it.</p>
      {error && <p role="alert" className="text-sm text-stopbath">{error}</p>}
      <div className="flex gap-2">
        <button className="btn btn-primary" disabled={busy}>Save words</button>
        <button type="button" className="btn" onClick={() => onDone(false)}>Cancel</button>
      </div>
    </form>
  );
}

const onYouTube = (run) => run.posts.some((p) => p.platform === 'youtube' && ['scheduled', 'private', 'uploaded'].includes(p.state));
const CONFIRM = {
  skip: (run) => `Skip this video?${onYouTube(run) ? ' It will be deleted from YouTube.' : ''} Nothing else is made in its place.`,
  remake: (run) => `Make a different video for this slot?${onYouTube(run) ? ' This one will be deleted from YouTube.' : ' This one is thrown away.'}`,
};

/** One video, large: the picture, where it is, and everything you can do with it. */
export default function RunPanel({ run, onChange, heading: Heading = 'h1' }) {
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
  const { timezone } = run;
  const wide = isWide(run);
  const blocked = run.posts.filter((p) => p.blocked);
  const canRepost = run.state !== 'held' && run.posts.some((p) => p.state === 'failed');
  const over = ['posted', 'skipped'].includes(run.state);
  const willPost = run.postAt && [...WORKING, 'scheduled'].includes(run.state);
  const approveLabel = run.postAt && new Date(run.postAt) > new Date() ? `Approve for ${timeIn(run.postAt, timezone)}` : 'Approve and post now';

  return (
    <article className={`grid gap-8 ${wide ? '' : 'md:grid-cols-[minmax(0,300px)_1fr] lg:grid-cols-[minmax(0,340px)_1fr] lg:gap-12'}`}>
      <div className={wide ? '' : 'mx-auto w-full max-w-[300px] md:max-w-none'}>
        <div className={`relative overflow-hidden rounded-lg border border-seam bg-[#0d0706] ${wide ? 'aspect-video' : 'aspect-[9/16]'}`}>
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
          <span>{run.show.name}</span>
          <span>{run.kind === 'manual' ? 'Made on request, ' : ''}{dayText(run.day)}</span>
          {run.take > 1 && <span>Take {run.take}</span>}
        </div>
        <Heading className="h-display mt-4 text-5xl text-balance lg:text-6xl">{c.screenTitle || 'Choosing what to make'}</Heading>
        {c.title && <p className="mt-3 text-lg">{c.title}</p>}
        {c.line && <p className="mt-2 font-mono text-xs leading-relaxed text-dim">{c.line}</p>}
        {willPost && <p className="mt-4 text-safelight">Posts at {timeIn(run.postAt, timezone)}, {countdown(run.postAt)}</p>}

        {run.holdReason && <p className="mt-5 rounded-md border border-safelight/50 bg-safelight/10 p-4 text-sm">{run.holdReason}</p>}
        {run.error && <p className="mt-5 rounded-md border border-stopbath/50 p-4 text-sm text-stopbath">{run.error}</p>}
        {blocked.map((p) => <p key={p.platform} className="mt-5 rounded-md border border-stopbath/50 p-4 text-sm text-stopbath">{PLATFORM[p.platform]}: {p.blocked}</p>)}

        <div className="mt-6 flex flex-wrap gap-2">
          {run.state === 'held' && run.videoUrl && <button className="btn btn-primary" disabled={!!busy} onClick={() => act('approve')}><Send size={14} /> {approveLabel}</button>}
          {run.state === 'failed' && <button className="btn btn-primary" disabled={!!busy} onClick={() => act('retry')}><RotateCcw size={14} /> Try again</button>}
          {c.title && run.state !== 'skipped' && <button className="btn" disabled={!!busy} onClick={() => setEditing((v) => !v)}><Pencil size={14} /> Edit words</button>}
          {run.state !== 'posted' && <button className="btn" disabled={!!busy} onClick={() => act('remake')}><RefreshCw size={14} className={busy === 'remake' ? 'animate-spin' : ''} /> Remake</button>}
          {!over && <button className="btn btn-danger" disabled={!!busy} onClick={() => act('skip')}><SkipForward size={14} /> Skip</button>}
{canRepost && <button className="btn" disabled={!!busy} onClick={() => act('repost')}><RotateCcw size={14} /> Post again where it failed</button>}
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-stopbath">{error}</p>}
        {editing && <Words run={run} onDone={(saved) => { setEditing(false); if (saved) onChange(); }} />}

        <div className="mt-8"><Progress run={run} /></div>
      </div>
    </article>
  );
}
