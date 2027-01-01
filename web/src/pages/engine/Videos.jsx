import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { api, errorText } from '../../api.js';
import { useEngine, WORKING } from '../../engine.js';
import RunCard from '../../components/engine/RunCard.jsx';
import RunPanel from '../../components/engine/RunPanel.jsx';

const pace = (run) => (run && WORKING.includes(run.state) ? 4000 : 15_000);

export function Videos() {
  const { data, error } = useEngine('/runs', 20_000);
  const [older, setOlder] = useState({ runs: [], next: undefined });
  const [moreError, setMoreError] = useState(null);
  const next = older.next === undefined ? data?.next : older.next;
  const more = async () => {
    try {
      const r = (await api.get('/engine/runs', { params: { before: next } })).data;
      setOlder((o) => ({ runs: [...o.runs, ...r.runs], next: r.next }));
    } catch (e) {
      setMoreError(errorText(e));
    }
  };
  const first = data?.runs || [];
  const shown = new Set(first.map((r) => r.id));
  const runs = [...first, ...older.runs.filter((r) => !shown.has(r.id))];
  return (
    <div>
      <h1 className="h-display text-5xl">Videos</h1>
      {(error || moreError) && <p role="alert" className="mt-4 text-sm text-stopbath">{error || moreError}</p>}
      {data && !runs.length && <p className="mt-6 text-dim">Videos show up here as they are made, including skipped and failed ones.</p>}
      <div className="mt-8 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-5">{runs.map((r) => <RunCard key={r.id} run={r} />)}</div>
      {next && <button className="btn mt-8" onClick={more}>Show older</button>}
    </div>
  );
}

export function Video() {
  const { id } = useParams();
  const { data: run, error, reload } = useEngine(`/runs/${id}`, pace);
  const show = useEngine('/show');
  return (
    <div>
      <Link to="/app/videos" className="mb-8 inline-flex items-center gap-1 text-sm text-dim hover:text-paper"><ArrowLeft size={14} /> Videos</Link>
      {(error || show.error) && <p role="alert" className="mb-4 text-sm text-stopbath">{error || show.error}</p>}
      {run && show.data && <RunPanel key={`${run.id}-${run.take}`} run={run} timezone={show.data.timezone} onChange={reload} />}
    </div>
  );
}
