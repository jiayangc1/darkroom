import { Link } from 'react-router';
import { dayText, isWide } from '../../engine.js';
import StateTag from './StateTag.jsx';

export default function RunCard({ run }) {
  return (
    <Link to={`/app/videos/${run.id}`} className="group block">
      <div className={`${isWide(run) ? 'aspect-video' : 'aspect-[9/16]'} overflow-hidden rounded-md border border-seam bg-tray group-hover:border-dim`}>
        {run.posterUrl
          ? <img loading="lazy" className="h-full w-full object-cover" src={run.posterUrl} alt="" />
          : <div className="grid h-full place-items-center p-3 text-center text-xs text-dim">No picture</div>}
      </div>
      <div className="mt-2.5 truncate text-sm font-medium">{run.content.title || run.show.name}</div>
      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-dim"><StateTag state={run.state} /> {dayText(run.day, { month: 'short', day: 'numeric' })}</div>
    </Link>
  );
}
