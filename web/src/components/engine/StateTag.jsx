import { STATE } from '../../engine.js';

const TONE = {
  live: 'border-safelight/50 text-safelight',
  ask: 'border-safelight bg-safelight text-room',
  good: 'border-fixer/50 text-fixer',
  bad: 'border-stopbath/60 text-stopbath',
  quiet: 'border-seam text-dim',
};

export default function StateTag({ state }) {
  const s = STATE[state] || { label: state, tone: 'quiet' };
  return (
    <span className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs font-medium ${TONE[s.tone]}`}>
      {s.tone === 'live' && <span className="h-1.5 w-1.5 rounded-full bg-safelight motion-safe:animate-pulse" />}
      {s.label}
    </span>
  );
}
