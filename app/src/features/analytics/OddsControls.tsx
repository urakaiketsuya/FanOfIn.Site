export function Slider({ label, value, min = 0, max, change }: {
  label: string; value: number; min?: number; max: number; change: (n: number) => void;
}) {
  return <label className="block">
    <span className="flex justify-between gap-2">{label}<b>{value}</b></span>
    <input className="block min-h-control w-full accent-ctp-blue" type="range" aria-label={label}
      min={min} max={max} value={value} onChange={event => change(event.currentTarget.valueAsNumber)} />
  </label>;
}
