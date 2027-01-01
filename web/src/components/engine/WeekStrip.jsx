import { Link } from 'react-router';
import { dayText, STATE, timeIn } from '../../engine.js';

const LIT = 'bg-seam hover:bg-seam/70';

/** The next seven days as a strip of film. A frame is lit once its video exists; a day with two shows has two frames. */
export default function WeekStrip({ week }) {
  return (
    <section aria-label="The next seven days" className="overflow-x-auto">
      <div className="film-edge min-w-[700px] !py-5">
        <ol className="grid grid-cols-7 gap-2 px-2">
          {week.map((d, i) => (
            <li key={d.day} className="flex flex-col">
              <div className="mb-1.5 flex items-baseline justify-between px-1 text-sm">
                <span className={i === 0 ? 'text-safelight' : ''}>{i === 0 ? 'Today' : dayText(d.day, { weekday: 'short' })}</span>
                <span className="text-dim">{dayText(d.day, { day: 'numeric' })}</span>
              </div>
              <div className="flex flex-1 flex-col gap-1.5">
                {d.slots.map((s) => {
                  const body = (
                    <>
                      <span className="block truncate">{s.show}</span>
                      <span className="block truncate text-dim">{s.run ? STATE[s.run.state]?.label : timeIn(s.postAt, s.timezone)}</span>
                    </>
                  );
                  const box = 'block min-h-14 rounded-sm p-2 text-xs leading-relaxed';
                  return s.run
                    ? <Link key={s.show} to={`/app/videos/${s.run.id}`} className={`${box} ${LIT}`} title={s.run.title || ''}>{body}</Link>
                    : <div key={s.show} className={`${box} bg-tray`}>{body}</div>;
                })}
                {!d.slots.length && <div className="min-h-14 rounded-sm border border-dashed border-seam p-2 text-xs text-dim">No video</div>}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
