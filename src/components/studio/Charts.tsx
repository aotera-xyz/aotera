/*
 * Small SVG charts drawn for Aotera (no chart library). Lines draw themselves in (stroke-dashoffset via pathLength=1) when the
 * component mounts; with reduced motion they are simply there.
 */

type Series = { values: number[]; color: string; width?: number; dash?: string; label: string };

function scale(vals: number[][], pad = 0.06) {
  const all = vals.flat().filter(Number.isFinite);
  let lo = Math.min(...all);
  let hi = Math.max(...all);
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { lo: 0, hi: 1 };
  if (hi === lo) {
    hi += 1;
    lo -= 1;
  }
  const p = (hi - lo) * pad;
  return { lo: lo - p, hi: hi + p };
}

function pathOf(values: number[], w: number, h: number, lo: number, hi: number) {
  const n = values.length;
  return values.map((v, i) => `${i === 0 ? "M" : "L"}${((i / Math.max(1, n - 1)) * w).toFixed(2)},${(h - ((v - lo) / (hi - lo)) * h).toFixed(2)}`).join("");
}

/** Sparkline of a price path, coloured by its end move. */
export function Spark({ values, w = 110, h = 30, color }: { values: number[]; w?: number; h?: number; color?: string }) {
  const { lo, hi } = scale([values], 0.1);
  const up = values[values.length - 1] >= values[0];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} className="draw block" aria-hidden="true">
      <path className="ln" pathLength={1} d={pathOf(values, w, h, lo, hi)} fill="none" stroke={color ?? (up ? "#8fe3a8" : "#ff8a73")} strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

/** Line chart with optional horizontal reference lines (strikes) and day ticks. */
export function LineChart({
  series,
  refs = [],
  h = 300,
  fmt = (v: number) => v.toFixed(0),
  testid,
}: {
  series: Series[];
  refs?: { value: number; label: string; color: string }[];
  h?: number;
  fmt?: (v: number) => string;
  testid?: string;
}) {
  const W = 1000;
  const L = 64;
  const R = 12;
  const T = 12;
  const B = 26;
  const iw = W - L - R;
  const ih = h - T - B;
  const { lo, hi } = scale([...series.map((s) => s.values), refs.map((r) => r.value)]);
  const n = series[0]?.values.length ?? 0;
  const ticks = 4;
  const y = (v: number) => T + ih - ((v - lo) / (hi - lo)) * ih;
  return (
    <figure className="m-0" data-testid={testid}>
      <svg viewBox={`0 0 ${W} ${h}`} className="draw block h-auto w-full" role="img" aria-label={series.map((s) => s.label).join(", ")}>
        {Array.from({ length: ticks + 1 }, (_, i) => lo + ((hi - lo) * i) / ticks).map((v, i) => (
          <g key={i}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="rgba(255,255,255,.07)" />
            <text x={L - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="rgba(255,255,255,.5)" fontFamily="var(--font-mono)">
              {fmt(v)}
            </text>
          </g>
        ))}
        {[0, Math.round((n - 1) / 2), n - 1].map((d) => (
          <text key={d} x={L + (d / Math.max(1, n - 1)) * iw} y={h - 6} textAnchor={d === 0 ? "start" : d === n - 1 ? "end" : "middle"} fontSize="11" fill="rgba(255,255,255,.5)" fontFamily="var(--font-mono)">
            day {d}
          </text>
        ))}
        {refs.map((r) => (
          <g key={r.label}>
            <line x1={L} x2={W - R} y1={y(r.value)} y2={y(r.value)} stroke={r.color} strokeDasharray="4 5" strokeWidth="1" />
            <text x={W - R - 4} y={y(r.value) - 5} textAnchor="end" fontSize="10.5" fill={r.color} fontFamily="var(--font-mono)">
              {r.label}
            </text>
          </g>
        ))}
        <g transform={`translate(${L},${T})`}>
          {series.map((s) => (
            <path key={s.label} className="ln" pathLength={1} d={pathOf(s.values, iw, ih, lo, hi)} fill="none" stroke={s.color} strokeWidth={s.width ?? 2} strokeDasharray={s.dash} strokeLinejoin="round" />
          ))}
        </g>
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-[var(--muted)]">
        {series.map((s) => (
          <span key={s.label} className="inline-flex items-center gap-2">
            <i className="inline-block h-[2px] w-4" style={{ background: s.color }} /> {s.label}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
