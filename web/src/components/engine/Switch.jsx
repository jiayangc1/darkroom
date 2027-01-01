export default function Switch({ checked, onChange, label, hint, disabled }) {
  return (
    <label className={`flex items-start justify-between gap-6 py-4 ${disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <span>
        <span className="block font-medium">{label}</span>
        {hint && <span className="mt-0.5 block text-sm text-dim">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" className="peer sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span
        aria-hidden="true"
        className="relative mt-0.5 h-6 w-11 shrink-0 rounded-full border border-seam bg-room transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-[18px] after:w-[18px] after:rounded-full after:bg-dim after:transition-transform peer-checked:border-safelight peer-checked:bg-safelight peer-checked:after:translate-x-5 peer-checked:after:bg-room peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-safelight"
      />
    </label>
  );
}
