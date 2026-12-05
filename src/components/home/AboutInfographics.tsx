/**
 * Small line drawings for the /about page (moved from the home page in phase 1).
 * One pen: navy or gold-ink line, ivory/tint fill.
 */
/* ---------- Mini infographics for the "what you get" bento ---------- */
export const MiniChecklist = () => (
  <svg viewBox="0 0 160 90" className="w-full h-24" aria-hidden="true">
    {[0, 1, 2].map((i) => (
      <g key={i} transform={`translate(8 ${10 + i * 26})`}>
        <rect width="20" height="20" rx="6" fill={i < 2 ? 'var(--gold-ink)' : 'none'} stroke="var(--gold-ink)" strokeWidth="2" />
        {i < 2 && <path d="M5 10l4 4 7-8" fill="none" stroke="var(--fx-ivory)" strokeWidth="2.4" strokeLinecap="round" />}
        <rect x="30" y="6" width={[110, 84, 96][i]} height="8" rx="4" fill="var(--gold-tint)" />
      </g>
    ))}
  </svg>
);
export const MiniSeating = () => (
  <svg viewBox="0 0 160 90" className="w-full h-24" aria-hidden="true">
    <circle cx="80" cy="45" r="22" fill="var(--gold-tint)" stroke="var(--gold-ink)" strokeWidth="2" />
    {Array.from({ length: 8 }, (_, i) => {
      const a = (Math.PI * 2 * i) / 8 - Math.PI / 2;
      return <circle key={i} cx={80 + Math.cos(a) * 36} cy={45 + Math.sin(a) * 36} r="6.5" fill={i === 0 ? 'var(--gold-ink)' : 'var(--surface)'} stroke="var(--gold-ink)" strokeWidth="2" />;
    })}
  </svg>
);
export const MiniTimeline = () => (
  <svg viewBox="0 0 160 90" className="w-full h-24" aria-hidden="true">
    <path d="M14 45H146" stroke="var(--surface-2)" strokeWidth="6" strokeLinecap="round" />
    {[14, 58, 102, 146].map((x, i) => (
      <g key={x}>
        <circle cx={x} cy="45" r="9" fill={i < 3 ? 'var(--ink-2)' : 'var(--surface)'} stroke="var(--ink-2)" strokeWidth="2.5" />
        <rect x={x - 14} y={i % 2 ? 62 : 16} width="28" height="7" rx="3.5" fill="var(--surface-2)" />
      </g>
    ))}
  </svg>
);
export const MiniInvite = () => (
  <svg viewBox="0 0 160 90" className="w-full h-24" aria-hidden="true">
    <rect x="34" y="14" width="92" height="62" rx="8" fill="var(--gold-tint)" stroke="var(--gold-ink)" strokeWidth="2" />
    <path d="M34 22l46 30 46-30" fill="none" stroke="var(--gold-ink)" strokeWidth="2" />
    <circle cx="80" cy="56" r="8" fill="var(--gold-ink)" />
  </svg>
);
export const MiniRadar = () => (
  <svg viewBox="0 0 160 90" className="w-full h-24" aria-hidden="true">
    {[36, 24, 12].map((r) => <circle key={r} cx="80" cy="45" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="2" />)}
    <polygon points="80,12 108,36 100,68 62,64 50,34" fill="var(--ink-2)" fillOpacity=".25" stroke="var(--ink-2)" strokeWidth="2" />
  </svg>
);
export const MiniSeal = () => (
  <svg viewBox="0 0 160 90" className="w-full h-24" aria-hidden="true">
    <circle cx="80" cy="40" r="26" fill="var(--gold-tint)" stroke="var(--gold-ink)" strokeWidth="2" strokeDasharray="3 4" />
    <circle cx="80" cy="40" r="17" fill="var(--gold-ink)" />
    <path d="M72 40l6 6 11-12" fill="none" stroke="var(--fx-ivory)" strokeWidth="3" strokeLinecap="round" />
    <path d="M66 62l-6 20 20-10 20 10-6-20" fill="var(--gold-tint)" stroke="var(--gold-ink)" strokeWidth="2" strokeLinejoin="round" />
  </svg>
);

export function ReadinessGauge({ value }: { value: number }) {
  // 270° arc gauge with a tick ring.
  const R = 78, C = 105, start = 135, sweep = 270;
  const pt = (deg: number, rad: number) => [C + rad * Math.cos((deg * Math.PI) / 180), C + rad * Math.sin((deg * Math.PI) / 180)];
  const arc = (to: number) => {
    const [x0, y0] = pt(start, R); const [x1, y1] = pt(start + to, R);
    return `M${x0} ${y0} A${R} ${R} 0 ${to > 180 ? 1 : 0} 1 ${x1} ${y1}`;
  };
  const end = pt(start + (sweep * value) / 100, R);
  return (
    <svg viewBox="0 0 210 210" className="w-full h-full" aria-hidden="true">
      {Array.from({ length: 41 }, (_, i) => {
        const d = start + (sweep * i) / 40; const [a, b] = pt(d, 92); const [c, e] = pt(d, i % 5 ? 96 : 100);
        return <line key={i} x1={a} y1={b} x2={c} y2={e} stroke="var(--fx-taupe)" strokeWidth={i % 5 ? 1 : 1.6} />;
      })}
      <path d={arc(sweep)} fill="none" stroke="var(--fx-sand)" strokeWidth="4" strokeLinecap="round" />
      <path d={arc((sweep * value) / 100)} fill="none" stroke="var(--fx-gold)" strokeWidth="4" strokeLinecap="round" />
      <circle cx={end[0]} cy={end[1]} r="9" fill="var(--fx-gold)" fillOpacity=".25" />
      <circle cx={end[0]} cy={end[1]} r="4.5" fill="var(--fx-gold)" />
    </svg>
  );
}

