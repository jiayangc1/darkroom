import { useState } from 'react';
import { Link } from 'react-router';
import { Clapperboard } from 'lucide-react';
import { api, errorText } from '../../api.js';
import { ago } from '../../format.js';
import { countdown, useEngine, WORKING } from '../../engine.js';
import RunPanel from '../../components/engine/RunPanel.jsx';
import RunCard from '../../components/engine/RunCard.jsx';
import WeekStrip from '../../components/engine/WeekStrip.jsx';

const pace = (d) => (d?.current && WORKING.includes(d.current.state) ? 4000 : 15_000);
const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** What the owner has to fix before videos can go out, most urgent first. */
function notices({ show, channel, maker, renderer, songs }) {
  const out = [];
  if (!maker.online) {
    out.push(maker.seen
      ? { text: `The maker on Proxmox is offline. It last checked in ${ago(maker.seen)}.`, bad: true }
      : { text: 'The maker on Proxmox has not been set up yet, so no video can be made.', bad: true });
  }
  if (renderer.state === 'offline') out.push({ text: 'The Mac Studio is offline. Renders wait until it is back.', bad: true });
  if (!channel) out.push({ text: 'YouTube is not connected.', to: '/app/channels', action: 'Connect it' });
  else if (channel.status !== 'connected') out.push({ text: 'YouTube needs you to sign in again.', to: '/app/channels', action: 'Reconnect', bad: true });
  if (!songs.ready) out.push({ text: 'There are no songs ready to use.', to: '/app/songs', action: 'Add songs' });
  else if (songs.unused < 5 && !show.settings.topUp) out.push({ text: `Only ${songs.unused} unused ${songs.unused === 1 ? 'song is' : 'songs are'} left.`, to: '/app/songs', action: 'Add songs' });
  if (!show.enabled) out.push({ text: 'The daily schedule is off.', to: '/app/show', action: 'Turn it on' });
  else if (show.rehearsal) out.push({ text: 'Rehearsal is on, so nothing goes public.', to: '/app/show', action: 'Change' });
  return out;
}

export default function Today() {
  const { data, error, reload } = useEngine(`?tz=${encodeURIComponent(ZONE)}`, pace);
  const [making, setMaking] = useState(false);
  const [makeError, setMakeError] = useState(null);

  const makeOne = async () => {
    setMaking(true);
    setMakeError(null);
    try {
      await api.post('/engine/runs');
      await reload();
    } catch (e) {
      setMakeError(errorText(e));
    } finally {
      setMaking(false);
    }
  };

  if (!data) return error ? <p role="alert" className="text-stopbath">{error}</p> : <div className="h-96" aria-busy="true" />;
  const { show, current, week, recent } = data;
  const next = week.find((d) => d.on && !d.run && new Date(d.postAt) > new Date());

  return (
    <div className="space-y-12">
      <div>
        {error && <p role="alert" className="mb-4 text-sm text-stopbath">{error}</p>}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-dim">{show.enabled && next ? `Next slot ${countdown(next.postAt)}` : show.name}</p>
          <button className="btn" onClick={makeOne} disabled={making}><Clapperboard size={14} /> Make one now</button>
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
        <RunPanel key={`${current.id}-${current.take}`} run={current} timezone={show.timezone} onChange={reload} />
      ) : (
        <section className="rounded-lg border border-dashed border-seam px-6 py-16 text-center">
          <h1 className="h-display text-5xl">Nothing made yet</h1>
          <p className="mx-auto mt-4 max-w-md text-dim">Make one now to see how a video turns out, or switch on the daily schedule and the first one starts at {show.startTime}.</p>
        </section>
      )}

      <WeekStrip week={week} timezone={show.timezone} enabled={show.enabled} />

      {recent.length > 0 && (
        <section>
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="text-lg font-semibold">Recent videos</h2>
            <Link to="/app/videos" className="text-sm text-safelight hover:underline">See all</Link>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">{recent.map((r) => <RunCard key={r.id} run={r} />)}</div>
        </section>
      )}
    </div>
  );
}
