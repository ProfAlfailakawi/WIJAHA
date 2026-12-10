import React from 'react';

/**
 * «الدار» scenes: the top-down furniture of each room, in the same drawing language as «المجلس الحي»
 * (warm wood, navy leather, gold piping, red rug). Every scene is drawn in a 140 x 90 box centred on (0,0)
 * and scaled to its room by DarHouse. Decorative only: the room's link carries the name.
 */

const N = 'var(--fx-navy)', N2 = 'var(--fx-navy-2)', G = 'var(--fx-gold)', GD = 'var(--fx-gold-deep)';
const IV = 'var(--fx-ivory)', CR = 'var(--fx-cream)', SA = 'var(--fx-sand)', TP = 'var(--fx-taupe)';
const SL = 'var(--fx-slate)', GR = 'var(--fx-green)', RD = 'var(--fx-red)', WD = 'var(--fx-wood)';
const WATER = 'color-mix(in srgb, var(--fx-navy-2) 30%, var(--fx-ivory))';

type SceneProps = { p: string };

const BOOKS = [N2, RD, G, GR, IV, TP, N, GD];

function Shelf({ x, y, w, seed }: { x: number; y: number; w: number; seed: number }) {
  const out: React.ReactNode[] = [];
  let cx = x + 2, i = seed;
  while (cx < x + w - 6) {
    const bw = 4 + ((i * 7) % 4);
    const bh = 13 + ((i * 5) % 6);
    out.push(<rect key={cx} x={cx} y={y + 18 - bh} width={bw} height={bh} rx={0.8} fill={BOOKS[i % BOOKS.length]} stroke={N} strokeWidth={0.4} />);
    cx += bw + 0.6; i += 1;
  }
  return <g>{out}<rect x={x} y={y + 18} width={w} height={2.4} fill={WD} /></g>;
}

function Frame({ x, y, w, h, kind }: { x: number; y: number; w: number; h: number; kind: number }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={1.5} fill={G} stroke={GD} strokeWidth={1} />
      <rect x={x + 3} y={y + 3} width={w - 6} height={h - 6} fill={kind % 2 ? CR : IV} />
      <circle cx={x + w * (kind % 2 ? 0.66 : 0.3)} cy={y + h * 0.36} r={Math.min(w, h) * 0.12} fill={kind % 3 === 0 ? RD : GD} />
      <path d={`M${x + 3} ${y + h - 3} L${x + w * 0.38} ${y + h * 0.5} L${x + w * 0.6} ${y + h * 0.72} L${x + w * 0.78} ${y + h * 0.56} L${x + w - 3} ${y + h - 3}Z`} fill={kind % 2 ? N2 : GR} opacity={0.85} />
    </g>
  );
}

export function SceneMajlis({ p }: SceneProps) {
  return (
    <g>
      <rect x={-34} y={-18} width={68} height={50} rx={3} fill={`url(#${p}-rug)`} stroke={G} strokeWidth={1.2} />
      <rect x={-64} y={-42} width={128} height={17} rx={7} fill={`url(#${p}-stage)`} stroke={G} strokeWidth={1} />
      <rect x={-64} y={-42} width={17} height={82} rx={7} fill={`url(#${p}-stage)`} stroke={G} strokeWidth={1} />
      <rect x={47} y={-42} width={17} height={82} rx={7} fill={`url(#${p}-stage)`} stroke={G} strokeWidth={1} />
      {[-36, -14, 8, 30].map((cx) => <circle key={cx} cx={cx} cy={-33} r={4.2} fill={CR} stroke={G} strokeWidth={0.6} />)}
      {[-18, 4, 26].map((cy) => <g key={cy}><circle cx={-55} cy={cy} r={4.2} fill={CR} stroke={G} strokeWidth={0.6} /><circle cx={55} cy={cy} r={4.2} fill={CR} stroke={G} strokeWidth={0.6} /></g>)}
      <circle cx={0} cy={8} r={9} fill={WD} stroke={G} strokeWidth={1.2} />
      <circle cx={0} cy={8} r={3.4} fill={G} />
    </g>
  );
}

export function SceneLibrary() {
  return (
    <g>
      <rect x={-64} y={-44} width={128} height={64} rx={3} fill={WD} stroke={GD} strokeWidth={1.2} />
      {[-42, -22, -2].map((y, r) => <Shelf key={y} x={-61} y={y} w={122} seed={r * 3 + 1} />)}
      <rect x={-62} y={-46} width={124} height={3} fill={G} />
      <rect x={-20} y={26} width={40} height={18} rx={8} fill={N2} stroke={G} strokeWidth={1} />
      <rect x={-14} y={30} width={28} height={10} rx={5} fill={CR} />
      <circle cx={46} cy={36} r={7} fill={G} stroke={GD} strokeWidth={1} />
      <circle cx={46} cy={36} r={3} fill={CR} />
    </g>
  );
}

export function SceneOrg() {
  const flags: Array<[number, string]> = [[-42, GR], [0, RD], [42, N2]];
  return (
    <g>
      {flags.map(([x, c]) => (
        <g key={x}>
          <line x1={x} y1={-40} x2={x} y2={20} stroke={GD} strokeWidth={2} />
          <circle cx={x} cy={-42} r={3} fill={G} />
          <path d={`M${x} -38 q12 -5 24 0 t0 20 q-12 5 -24 0z`} fill={c} stroke={G} strokeWidth={0.8} />
          <path d={`M${x} -28 q12 -5 24 0`} fill="none" stroke={G} strokeWidth={1.4} />
        </g>
      ))}
      <rect x={-58} y={24} width={116} height={16} rx={4} fill={WD} stroke={G} strokeWidth={1} />
      <rect x={-20} y={27} width={40} height={4} rx={2} fill={CR} />
    </g>
  );
}

export function SceneReview() {
  return (
    <g>
      <rect x={-52} y={-42} width={78} height={80} rx={4} fill={IV} stroke={TP} strokeWidth={1} />
      {[-30, -22, -14, -6, 2].map((y) => <line key={y} x1={-42} y1={y} x2={y === 2 ? -4 : 16} y2={y} stroke={TP} strokeWidth={1.4} strokeLinecap="round" />)}
      <path d="M6 24 l-6 20 l8 -5 l6 9 l4 -22z" fill={RD} />
      <path d="M30 24 l6 20 l-8 -5 l-6 9 l-4 -22z" fill={GD} />
      <circle cx={18} cy={14} r={24} fill={G} stroke={GD} strokeWidth={2} />
      <circle cx={18} cy={14} r={18} fill="none" stroke={GD} strokeWidth={1} strokeDasharray="2 3" />
      <rect x={6} y={2} width={24} height={24} fill="none" stroke={N} strokeWidth={1.6} />
      <rect x={6} y={2} width={24} height={24} fill="none" stroke={N} strokeWidth={1.6} transform="rotate(45 18 14)" />
      <path d="M10 14 l6 6 l11 -12" fill="none" stroke={N} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

export function SceneMirror({ p }: SceneProps) {
  return (
    <g>
      <path d="M-26 44 V-12 a26 30 0 0 1 52 0 V44Z" fill={G} stroke={GD} strokeWidth={1.4} />
      <path d="M-21 40 V-12 a21 25 0 0 1 42 0 V40Z" fill={`color-mix(in srgb, ${SL} 30%, ${IV})`} />
      <path d="M-21 40 V-12 a21 25 0 0 1 42 0 V40Z" fill={`url(#${p}-sheen)`} />
      <path d="M-16 30 L8 -28 M-6 36 L18 -22" stroke={IV} strokeWidth={3} opacity={0.5} />
      <circle cx={0} cy={-6} r={7} fill={N2} />
      <path d="M-14 40 q0 -26 14 -26 q14 0 14 26z" fill={N2} />
      <rect x={-34} y={42} width={68} height={4} rx={2} fill={WD} />
      <circle cx={-52} cy={-2} r={5} fill={G} opacity={0.9} /><circle cx={52} cy={-2} r={5} fill={G} opacity={0.9} />
    </g>
  );
}

export function SceneGallery() {
  return (
    <g>
      <Frame x={-64} y={-38} w={44} h={32} kind={0} />
      <Frame x={-12} y={-44} w={38} h={46} kind={1} />
      <Frame x={34} y={-34} w={32} h={26} kind={2} />
      <Frame x={-46} y={2} w={34} h={34} kind={3} />
      <Frame x={2} y={10} w={60} h={30} kind={4} />
      <line x1={-8} y1={-44} x2={7} y2={-50} stroke={GD} strokeWidth={0.8} />
    </g>
  );
}

export function SceneCourtyard() {
  return (
    <g>
      <path d="M-40 0 L-70 -42 M40 0 L70 -42 M-40 0 L-70 42 M40 0 L70 42" stroke={TP} strokeWidth={2.4} strokeDasharray="4 5" />
      <circle r={44} fill={SA} stroke={TP} strokeWidth={1.4} />
      <circle r={36} fill={WATER} stroke={GD} strokeWidth={2} />
      <circle r={26} fill="none" stroke={IV} strokeWidth={1} opacity={0.7} />
      {Array.from({ length: 8 }).map((_, i) => (
        <path key={i} d="M0 -6 q6 -14 0 -26" fill="none" stroke={IV} strokeWidth={2} strokeLinecap="round" transform={`rotate(${i * 45})`} />
      ))}
      <circle r={9} fill={G} stroke={GD} strokeWidth={1.4} />
      <circle r={3.4} fill={IV} />
      {[[-62, -34], [62, -34], [-62, 34], [62, 34]].map(([x, y]) => (
        <g key={`${x}${y}`} transform={`translate(${x} ${y})`}>
          <circle r={11} fill={GR} /><circle r={11} fill="none" stroke={N} strokeWidth={0.6} opacity={0.5} />
          {[0, 60, 120].map((a) => <line key={a} x1={-9} y1={0} x2={9} y2={0} stroke={IV} strokeWidth={1} opacity={0.5} transform={`rotate(${a})`} />)}
        </g>
      ))}
    </g>
  );
}

export function SceneDesk() {
  return (
    <g>
      <rect x={-54} y={-38} width={108} height={46} rx={5} fill={WD} stroke={G} strokeWidth={1.2} />
      <rect x={-26} y={-33} width={44} height={32} rx={2} fill={IV} />
      {[-26, -19, -12].map((y) => <line key={y} x1={-20} y1={y} x2={12} y2={y} stroke={TP} strokeWidth={1.3} strokeLinecap="round" />)}
      <rect x={26} y={-34} width={22} height={34} rx={2} fill={CR} stroke={GD} strokeWidth={1} />
      <rect x={32} y={-37} width={10} height={5} rx={1.5} fill={G} />
      <path d="M31 -24 l3 3 l6 -7 M31 -14 l3 3 l6 -7" fill="none" stroke={GR} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={-42} cy={-24} r={7} fill={G} stroke={GD} strokeWidth={1} /><circle cx={-42} cy={-24} r={2.6} fill={CR} />
      <rect x={-20} y={16} width={40} height={26} rx={11} fill={N2} stroke={G} strokeWidth={1} />
      <rect x={-13} y={20} width={26} height={9} rx={4.5} fill={CR} />
    </g>
  );
}

export function SceneGuestbook({ p }: SceneProps) {
  return (
    <g>
      <circle r={42} fill={`url(#${p}-wood)`} stroke={G} strokeWidth={1.6} />
      <circle r={36} fill="none" stroke={G} strokeWidth={0.8} strokeDasharray="2 4" />
      <path d="M-30 -20 h28 a2 2 0 0 1 2 2 v36 a2 2 0 0 1 -2 2 h-28z" fill={IV} stroke={TP} strokeWidth={0.8} />
      <path d="M2 -20 h28 v40 h-28 a2 2 0 0 1 -2 -2 v-36 a2 2 0 0 1 2 -2z" fill={CR} stroke={TP} strokeWidth={0.8} />
      <line x1={0} y1={-20} x2={0} y2={20} stroke={GD} strokeWidth={1.4} />
      {[-12, -5, 2, 9].map((y) => <g key={y}><line x1={-24} y1={y} x2={-7} y2={y} stroke={TP} strokeWidth={1.2} strokeLinecap="round" /><line x1={8} y1={y} x2={24} y2={y} stroke={TP} strokeWidth={1.2} strokeLinecap="round" /></g>)}
      <path d="M-4 20 v12 l4 -3 l4 3 v-12z" fill={RD} />
      <line x1={34} y1={-26} x2={14} y2={10} stroke={G} strokeWidth={3.4} strokeLinecap="round" />
      <path d="M14 10 l-3 6 l7 -3z" fill={N} />
    </g>
  );
}

export function SceneDining() {
  const xs = [-30, 0, 30];
  return (
    <g>
      {xs.map((x) => <g key={x}><rect x={x - 9} y={-42} width={18} height={12} rx={5} fill={N2} stroke={G} strokeWidth={0.8} /><rect x={x - 9} y={30} width={18} height={12} rx={5} fill={N2} stroke={G} strokeWidth={0.8} /></g>)}
      <rect x={-56} y={-26} width={112} height={52} rx={24} fill={WD} stroke={G} strokeWidth={1.4} />
      <rect x={-46} y={-4} width={92} height={8} rx={2} fill={RD} opacity={0.9} />
      {xs.flatMap((x) => [-14, 14].map((y) => <g key={`${x}${y}`}><circle cx={x} cy={y} r={8} fill={IV} stroke={G} strokeWidth={1.2} /><circle cx={x} cy={y} r={4} fill="none" stroke={TP} strokeWidth={0.8} /></g>))}
      <circle r={6} fill={G} stroke={GD} strokeWidth={1.2} /><circle r={2.4} fill={IV} />
    </g>
  );
}

export function SceneCoffee() {
  return (
    <g>
      <circle r={42} fill={G} stroke={GD} strokeWidth={2} />
      <circle r={34} fill="none" stroke={GD} strokeWidth={1} strokeDasharray="1.5 3.5" />
      <path d="M-4 -6 L26 -24 L29 -18 L2 6Z" fill={GD} stroke={N} strokeWidth={0.6} />
      <circle cx={-10} cy={4} r={15} fill={GD} stroke={N} strokeWidth={0.8} />
      <circle cx={-10} cy={4} r={9} fill={G} />
      <circle cx={-10} cy={4} r={3.4} fill={CR} stroke={GD} strokeWidth={0.8} />
      <path d="M-24 2 q-10 2 -6 12" fill="none" stroke={GD} strokeWidth={2.4} strokeLinecap="round" />
      {[[16, 18], [27, 10], [30, -4]].map(([x, y]) => <g key={`${x}${y}`}><circle cx={x} cy={y} r={6} fill={IV} stroke={N} strokeWidth={0.8} /><circle cx={x} cy={y} r={3} fill={WD} /></g>)}
      <circle cx={-26} cy={-22} r={8} fill={WD} stroke={N} strokeWidth={0.8} />
      {[[-29, -24], [-24, -20], [-27, -17], [-22, -25]].map(([x, y]) => <ellipse key={`${x}${y}`} cx={x} cy={y} rx={2.2} ry={1.4} fill={GD} />)}
    </g>
  );
}

export function SceneEntrance({ p }: SceneProps) {
  return (
    <g>
      <rect x={-72} y={24} width={144} height={7} rx={2} fill={N2} stroke={G} strokeWidth={0.8} />
      <rect x={-22} y={22} width={44} height={11} fill={CR} />
      <rect x={-13} y={-38} width={26} height={74} rx={3} fill={`url(#${p}-rug)`} stroke={G} strokeWidth={1.2} />
      <path d="M-22 27 V-4 M22 27 V-4" stroke={WD} strokeWidth={4} strokeLinecap="round" />
      <path d="M-22 -4 A31 31 0 0 1 -13 24 M22 -4 A31 31 0 0 0 13 24" fill="none" stroke={TP} strokeWidth={1} strokeDasharray="2 3" />
      {[-52, 52].map((x) => <g key={x}><circle cx={x} cy={-26} r={13} fill={G} opacity={0.22} /><circle cx={x} cy={-26} r={6} fill={G} stroke={GD} strokeWidth={1} /><circle cx={x} cy={-26} r={2.4} fill={CR} /></g>)}
      <circle className="wj-dar-pulse" cx={0} cy={-26} r={6} fill="none" stroke={G} strokeWidth={1.6} />
      <circle cx={0} cy={-26} r={3.4} fill={G} />
    </g>
  );
}

export function SceneVisuals() {
  return (
    <g>
      <path d="M-34 36 L-28 -4 M-2 36 L-8 -4 M-18 36 V-4" stroke={WD} strokeWidth={2.2} strokeLinecap="round" />
      <rect x={-62} y={-42} width={52} height={44} rx={2} fill={G} stroke={GD} strokeWidth={1} />
      <rect x={-58} y={-38} width={44} height={36} fill={IV} />
      <rect x={-54} y={-34} width={36} height={28} fill="none" stroke={N2} strokeWidth={1.2} />
      {[[-46, -24], [-36, -24], [-26, -24], [-41, -14], [-31, -14]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r={3} fill={x < -35 ? GD : N2} />)}
      <rect x={2} y={-32} width={58} height={50} rx={2} fill={G} stroke={GD} strokeWidth={1} />
      <rect x={6} y={-28} width={50} height={42} fill={N2} />
      <g transform="translate(31 -7)" fill="none" stroke={G} strokeWidth={1.4}>
        <rect x={-12} y={-12} width={24} height={24} /><rect x={-12} y={-12} width={24} height={24} transform="rotate(45)" /><circle r={4} fill={G} />
      </g>
      <rect x={-6} y={26} width={64} height={14} rx={3} fill={IV} stroke={TP} strokeWidth={0.8} />
      {[0, 14, 28, 42].map((x) => <rect key={x} x={2 + x} y={30} width={9} height={6} rx={1.2} fill={[GD, RD, GR, N2][x / 14]} />)}
    </g>
  );
}

export function SceneCheck() {
  return (
    <g>
      <path d="M-28 40 V-14 a28 30 0 0 1 56 0 V40Z" fill={N2} stroke={G} strokeWidth={2.4} />
      <path d="M-22 40 V-14 a22 24 0 0 1 44 0 V40Z" fill={N} />
      <line x1={0} y1={-38} x2={0} y2={40} stroke={G} strokeWidth={1.4} />
      {[-16, -2, 12, 26].map((y) => <g key={y}><circle cx={-8} cy={y} r={1.8} fill={G} /><circle cx={8} cy={y} r={1.8} fill={G} /></g>)}
      <rect x={-34} y={40} width={68} height={5} rx={1.5} fill={TP} />
      <circle cx={30} cy={-22} r={13} fill={G} stroke={GD} strokeWidth={1.6} />
      <path d="M24 -22 l5 5 l9 -10" fill="none" stroke={N} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}
