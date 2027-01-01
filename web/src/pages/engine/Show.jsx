import { useState } from 'react';
import { api, errorText } from '../../api.js';
import { useEngine } from '../../engine.js';
import Switch from '../../components/engine/Switch.jsx';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const THEME = {
  uranium: ['Uranium', '#7dff3c'], ultraviolet: ['Ultraviolet', '#8b5cff'], magma: ['Magma', '#ff5a1f'],
  ice: ['Ice', '#4fd8f5'], rose: ['Rose', '#ff5f9e'], toxicgold: ['Toxic gold', '#f2c522'],
};
const ZONES = Intl.supportedValuesOf('timeZone');

function Section({ title, hint, children }) {
  return (
    <section className="grid gap-x-12 gap-y-5 border-t border-seam py-8 md:grid-cols-[220px_1fr]">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        {hint && <p className="mt-1 text-sm text-dim">{hint}</p>}
      </div>
      <div className="min-w-0 max-w-xl">{children}</div>
    </section>
  );
}

function Form({ show, onSaved }) {
  const [f, setF] = useState({
    startTime: show.startTime, postTime: show.postTime, timezone: show.timezone, days: show.days,
    handle: show.settings.handle || '', hashtags: (show.settings.hashtags || []).join(' '), themes: show.settings.themes || [], notifyUrl: show.settings.notifyUrl || '',
  });
  const [status, setStatus] = useState(null);
  const [error, setError] = useState(null);
  const set = (k) => (e) => {
    setStatus(null);
    setF((p) => ({ ...p, [k]: e.target.value }));
  };
  const flip = (k, v) => {
    setStatus(null);
    setF((p) => ({ ...p, [k]: p[k].includes(v) ? p[k].filter((x) => x !== v) : [...p[k], v] }));
  };
  const patch = async (body) => {
    setError(null);
    try {
      onSaved((await api.patch('/engine/show', body)).data);
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    }
  };
  const save = async (e) => {
    e.preventDefault();
    setStatus('saving');
    const ok = await patch({
      startTime: f.startTime, postTime: f.postTime, timezone: f.timezone, days: f.days,
      settings: { handle: f.handle.trim(), hashtags: f.hashtags.split(/[\s,]+/).filter(Boolean), themes: f.themes, notifyUrl: f.notifyUrl },
    });
    setStatus(ok ? 'saved' : null);
  };
  const rehearsalOff = (on) => {
    if (!on && !window.confirm('Turn rehearsal off? From now on, finished videos go public on your channel.')) return;
    patch({ rehearsal: on });
  };

  return (
    <form onSubmit={save}>
      <div className="mt-8 divide-y divide-seam border-t border-seam">
        <Switch checked={show.enabled} onChange={(v) => patch({ enabled: v })} label="Make a video every day" hint={`Starts at ${show.startTime}. If you switch this on after that, the first one is tomorrow's.`} />
        <Switch checked={show.rehearsal} onChange={rehearsalOff} label="Rehearsal" hint="Videos are made and uploaded as private, but never published." />
        <Switch checked={show.approval} onChange={(v) => patch({ approval: v })} label="Ask me before posting" hint="Every video waits until you approve it." />
      </div>

      <Section title="Schedule">
        <div className="grid grid-cols-2 gap-4">
          <label className="text-sm"><span className="mb-1.5 block">Start making at</span><input type="time" required className="field" value={f.startTime} onChange={set('startTime')} /></label>
          <label className="text-sm"><span className="mb-1.5 block">Post at</span><input type="time" required className="field" value={f.postTime} onChange={set('postTime')} /></label>
        </div>
        <label className="mt-4 block text-sm">
          <span className="mb-1.5 block">Timezone</span>
          <select className="field" value={f.timezone} onChange={set('timezone')}>{(ZONES.includes(f.timezone) ? ZONES : [f.timezone, ...ZONES]).map((z) => <option key={z} value={z}>{z.replaceAll('_', ' ')}</option>)}</select>
        </label>
        <fieldset className="mt-4 text-sm">
          <legend className="mb-1.5">Days</legend>
          <div className="flex flex-wrap gap-1.5">
            {DAYS.map((d, i) => (
              <button type="button" key={d} aria-pressed={f.days.includes(i)} aria-label={d} onClick={() => flip('days', i)} className={`btn ${f.days.includes(i) ? 'border-safelight text-safelight' : 'text-dim'}`}>{d.slice(0, 3)}</button>
            ))}
          </div>
        </fieldset>
        <p className="mt-4 text-sm text-dim">Changes apply to videos that have not started yet.</p>
      </Section>

      <Section title="Look" hint="Pick none to use them all.">
        <div className="flex flex-wrap gap-2">
          {show.themes.map((t) => {
            const on = f.themes.includes(t);
            return (
              <button type="button" key={t} aria-pressed={on} onClick={() => flip('themes', t)} className={`btn ${on ? 'border-paper' : 'text-dim'}`}>
                <span className="h-3 w-3 rounded-full" style={{ background: THEME[t]?.[1] }} /> {THEME[t]?.[0] || t}
              </button>
            );
          })}
        </div>
        <label className="mt-5 block text-sm"><span className="mb-1.5 block">Handle shown in the video</span><input className="field" placeholder="@yourchannel" value={f.handle} onChange={set('handle')} /></label>
      </Section>

      <Section title="Description" hint="Added below the words written for each video.">
        <label className="block text-sm"><span className="mb-1.5 block">Hashtags</span><input className="field" value={f.hashtags} onChange={set('hashtags')} /></label>
      </Section>

      <Section title="Alerts" hint="For videos that fail, get stuck or need your approval.">
        <label className="block text-sm"><span className="mb-1.5 block">Discord webhook address</span><input type="url" className="field" placeholder="https://discord.com/api/webhooks/…" value={f.notifyUrl} onChange={set('notifyUrl')} /></label>
      </Section>

      <div className="sticky bottom-0 flex items-center gap-4 border-t border-seam bg-room py-4">
        <button className="btn btn-primary" disabled={status === 'saving' || !f.days.length}>Save changes</button>
        <span role="status" className="text-sm text-fixer">{status === 'saved' && 'Saved'}</span>
        {error && <span role="alert" className="text-sm text-stopbath">{error}</span>}
      </div>
    </form>
  );
}

export default function Show() {
  const { data, error, setData } = useEngine('/show');
  return (
    <div>
      <h1 className="h-display text-5xl">{data?.name || 'Show'}</h1>
      {error && <p role="alert" className="mt-4 text-sm text-stopbath">{error}</p>}
      {data && <Form show={data} onSaved={setData} />}
    </div>
  );
}
