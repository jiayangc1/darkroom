import { useState } from 'react';
import { Link } from 'react-router';
import { Clapperboard } from 'lucide-react';
import { api, errorText } from '../../api.js';
import { ago } from '../../format.js';
import { countdown, FORMAT, PLATFORM, useEngine, WORKING } from '../../engine.js';
import RunPanel from '../../components/engine/RunPanel.jsx';
import RunCard from '../../components/engine/RunCard.jsx';
import WeekStrip from '../../components/engine/WeekStrip.jsx';

const pace = (d) => (d?.current && WORKING.includes(d.current.state) ? 4000 : 15_000);
const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** What the owner has to fix before videos can go out, most urgent first. */
function notices({ shows, channels, maker, renderer, songs }) {
  const out = [];
  if (!maker.online) {
    out.push(maker.seen
      ? { text: `The maker on Proxmox is offline. It last checked in ${ago(maker.seen)}.`, bad: true }
      : { text: 'The maker on Proxmox has not been set up yet, so no video can be made.', bad: true });
  }
  if (renderer.state === 'offline') out.push({ text: 'The Mac Studio is offline. Renders wait until it is back.', bad: true });
  for (const [p, c] of Object.entries(channels)) {
    if (c && c.status !== 'connected') out.push({ text: `${PLATFORM[p]} needs you to sign in again.`, to: '/app/channels', action: 'Reconnect', bad: true });
  }
  if (!Object.values(channels).some(Boolean)) out.push({ text: 'No channel is connected.', to: '/app/channels', action: 'Connect one' });
  const on = shows.filter((s) => s.enabled);
  const edits = shows.find((s) => s.type === 'chess');
  if (!songs.phonk) out.push({ text: 'There are no songs ready for chess edits.', to: '/app/songs', action: 'Add songs' });
  else if (songs.unused < 5 && !edits.settings.topUp) out.push({ text: `Only ${songs.unused} unused ${songs.unused === 1 ? 'song is' : 'songs are'} left.`, to: '/app/songs', action: 'Add songs' });
  if (on.some((s) => s.type === 'opening') && !songs.background) out.push({ text: 'There is no background music for opening lessons.', to: '/app/songs', action: 'Add some' });
  if (!on.length) out.push({ text: 'Both schedules are off, so nothing is made by itself.', to: '/app/shows', action: 'Turn one on' });
  const rehearsing = on.filter((s) => s.rehearsal).map((s) => s.name.toLowerCase());
  if (rehearsing.length) out.push({ text: `Rehearsal is on for ${rehearsing.join(' and ')}, so nothing from there goes public.`, to: '/app/shows', action: 'Change' });
  return out;
}

export default function Today() {
  const { data, error, reload } = useEngine(`?tz=${encodeURIComponent(ZONE)}`, pace);
  const [making, setMaking] = useState(false);
  const [style, setStyle] = useState('');
  const [makeError, setMakeError] = useState(null);

  const makeOne = async (show) => {
    setMaking(true);
    setMakeError(null);
    try {
      await api.post(`/engine/shows/${show.id}/make`, show.type === 'chess' && style ? { format: style } : {});
      await reload();
    } catch (e) {
      setMakeError(errorText(e));
    } finally {
      setMaking(false);
    }
  };

  if (!data) return error ? <p role="alert" className="text-stopbath">{error}</p> : <div className="h-96" aria-busy="true" />;
  const { shows, current, also, week, recent } = data;
  const next = week.flatMap((d) => d.slots).filter((x) => !x.run && new Date(x.postAt) > new Date()).sort((a, b) => new Date(a.postAt) - new Date(b.postAt))[0];

  return (
    <div className="space-y-12">
      <div>
        {error && <p role="alert" className="mb-4 text-sm text-stopbath">{error}</p>}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-dim">{next ? `Next: ${next.show.toLowerCase()} ${countdown(next.postAt)}` : 'Nothing is scheduled'}</p>
          <div className="flex flex-wrap gap-2">
            <select className="field w-auto" aria-label="Style of edit" value={style} onChange={(e) => setStyle(e.target.value)}>
              <option value="">Random style</option>
              {shows.find((s) => s.type === 'chess').formats.map((k) => <option key={k} value={k}>{FORMAT[k]?.[0] || k}</option>)}
            </select>
            {shows.map((s) => <button key={s.id} className="btn" onClick={() => makeOne(s)} disabled={making}><Clapperboard size={14} /> {s.type === 'opening' ? 'Make a lesson' : 'Make an edit'}</button>)}
          </div>
        </div>
        {makeError && <p role="alert" className="mt-2 text-right text-sm text-stopbath">{makeError}</p>}
        <ul className="mt-4 space-y-2 empty:hidden">
          {notices(data).map((n) => (
            <li key={n.text} className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-md border px-4 py-2.5 text-sm ${n.bad ? 'border-stopbath/50 text-stopbath' : 'border-seam'}`}>
              {n.text}
              {n.to && <Link to={n.to} className="font-medium text-safelight hover:underline">{n.action}</Link>}
            </li>
          ))}
        </ul>
      </div>

      {current ? (
        <RunPanel key={`${current.id}-${current.take}`} run={current} onChange={reload} />
      ) : (
        <section className="rounded-lg border border-dashed border-seam px-6 py-16 text-center">
          <h1 className="h-display text-5xl">Nothing made yet</h1>
          <p className="mx-auto mt-4 max-w-md text-dim">Make one now to see how a video turns out, or switch on a schedule under Shows.</p>
        </section>
      )}

      {also.length > 0 && (
        <section>
          <h2 className="mb-4 text-lg font-semibold">Also in progress</h2>
          <div className="grid grid-cols-2 items-end gap-4 sm:grid-cols-3 lg:grid-cols-4">{also.map((r) => <RunCard key={r.id} run={r} />)}</div>
        </section>
      )}

      <WeekStrip week={week} />

      {recent.length > 0 && (
        <section>
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="text-lg font-semibold">Recent videos</h2>
            <Link to="/app/videos" className="text-sm text-safelight hover:underline">See all</Link>
          </div>
          <div className="grid grid-cols-2 items-end gap-4 sm:grid-cols-3 lg:grid-cols-6">{recent.map((r) => <RunCard key={r.id} run={r} />)}</div>
        </section>
      )}
    </div>
  );
}
