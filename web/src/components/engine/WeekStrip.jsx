import { Link } from 'react-router';
import { dayText, STATE, timeIn } from '../../engine.js';

/** The next seven days as a strip of film. A frame is lit once its video exists. */
export default function WeekStrip({ week, timezone, enabled }) {
  return (
    <section aria-label="The next seven days" className="overflow-x-auto">
      <div className="film-edge min-w-[640px] !py-5">
        <ol className="grid grid-cols-7 gap-2 px-2">
          {week.map((d, i) => {
            const on = d.on && (enabled || d.run);
            const body = (
              <>
                <span className="flex items-baseline justify-between gap-1">
                  <span className={i === 0 ? 'text-safelight' : ''}>{i === 0 ? 'Today' : dayText(d.day, { weekday: 'short' })}</span>
                  <span className="text-dim">{dayText(d.day, { day: 'numeric' })}</span>
                </span>
                <span className="mt-auto block truncate text-xs text-dim">
                  {d.run ? STATE[d.run.state]?.label : on ? timeIn(d.postAt, timezone) : 'No video'}
                </span>
              </>
            );
            const box = `flex h-20 flex-col rounded-sm p-2.5 text-sm ${d.run ? 'bg-seam' : on ? 'bg-tray' : 'border border-dashed border-seam'}`;
            return (
              <li key={d.day}>
                {d.run ? <Link to={`/app/videos/${d.run.id}`} className={`${box} hover:bg-seam/70`} title={d.run.title || ''}>{body}</Link> : <div className={box}>{body}</div>}
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
