import { rupiah } from "@/lib/format";

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

/** Donat ringan (SVG). Bila semua nilai 0, tampil cincin kosong. */
export function Donut({ segments, centerLabel, centerValue }: { segments: DonutSegment[]; centerLabel: string; centerValue: string }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0);
  let offset = 0;
  return (
    <div className="flex flex-wrap items-center gap-6">
      <svg viewBox="0 0 140 140" className="size-36 shrink-0" role="img" aria-label={`${centerLabel}: ${centerValue}`}>
        <circle cx="70" cy="70" r={r} fill="none" stroke="#1c1c20" strokeWidth="14" />
        {total > 0 &&
          segments.map((s) => {
            const len = (Math.max(0, s.value) / total) * c;
            const el = <circle key={s.label} cx="70" cy="70" r={r} fill="none" stroke={s.color} strokeWidth="14" strokeDasharray={`${Math.max(0, len - 2)} ${c - Math.max(0, len - 2)}`} strokeDashoffset={-offset} transform="rotate(-90 70 70)" />;
            offset += len;
            return el;
          })}
        <text x="70" y="66" textAnchor="middle" fontSize="9" fill="#8e8b85">{centerLabel}</text>
        <text x="70" y="82" textAnchor="middle" fontSize="12" fontWeight="600" fill="#ece8df">{centerValue}</text>
      </svg>
      <ul className="grid gap-2 text-sm">
        {segments.map((s) => (
          <li key={s.label} className="flex items-center gap-2">
            <span className="size-2.5 rounded-sm" style={{ background: s.color }} />
            <span className="text-muted">{s.label}</span>
            <span className="num ml-auto pl-4 font-medium">{rupiah(s.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Grafik area sederhana untuk deret nilai (mis. uang kotor per heist). */
export function AreaChart({ points, labels }: { points: number[]; labels?: string[] }) {
  const W = 320;
  const H = 120;
  const pad = 6;
  if (points.length === 0) return <p className="grid h-28 place-items-center text-sm text-muted">Belum ada data heist.</p>;
  const max = Math.max(...points, 1);
  const step = points.length > 1 ? (W - pad * 2) / (points.length - 1) : 0;
  const xy = points.map((v, i) => [pad + (points.length > 1 ? i * step : (W - pad * 2) / 2), H - pad - (v / max) * (H - pad * 2)] as const);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const area = `${line} L${xy[xy.length - 1][0].toFixed(1)} ${H - pad} L${xy[0][0].toFixed(1)} ${H - pad} Z`;
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-32 w-full" role="img" aria-label={`Grafik ${points.length} heist, tertinggi ${rupiah(max)}`} preserveAspectRatio="none">
        <defs>
          <linearGradient id="area-g" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#d6b56d" stopOpacity="0.35" />
            <stop offset="1" stopColor="#d6b56d" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((g) => (
          <line key={g} x1={pad} x2={W - pad} y1={H - pad - g * (H - pad * 2)} y2={H - pad - g * (H - pad * 2)} stroke="#2a2a2f" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        ))}
        <path d={area} fill="url(#area-g)" />
        <path d={line} fill="none" stroke="#d6b56d" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        {xy.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="2.6" fill="#0b0b0d" stroke="#d6b56d" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      {labels && labels.length > 0 && (
        <div className="mt-1 flex justify-between text-[11px] text-muted">
          <span>{labels[0]}</span>
          <span>{labels[labels.length - 1]}</span>
        </div>
      )}
    </div>
  );
}
