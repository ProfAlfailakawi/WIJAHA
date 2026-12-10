/**
 * «نقشة المناسبة»: a sadu-inspired woven pattern generated from a seed (project id, title, country, guest count).
 * Pure and deterministic: the same seed always weaves the same cloth, and no two events share one.
 * Cells are mirrored left/right like real sadu, so every pattern reads as one calm, balanced weave.
 */
export type NaqshCell = 0 | 1 | 2 | 3; // 0 ground, 1 thread A, 2 thread B, 3 accent (gold)

export interface NaqshSpec {
  cols: number;
  rows: number;
  cells: NaqshCell[][];
  /** Which motif family the seed chose (drives nothing visual by itself; kept for tests and labels). */
  motif: 'diamond' | 'stairs' | 'zigzag' | 'star';
}

/** FNV-1a then mulberry32: tiny, stable across engines. */
export function hashSeed(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MOTIFS: NaqshSpec['motif'][] = ['diamond', 'stairs', 'zigzag', 'star'];

export function buildNaqsh(seed: string, opts: { cols?: number; rows?: number } = {}): NaqshSpec {
  const cols = opts.cols && opts.cols % 2 === 1 ? opts.cols : 13; // odd: a centre column
  const rows = Math.max(4, opts.rows ?? 12);
  const rand = rng(hashSeed(seed || 'wijaha'));
  const motif = MOTIFS[Math.floor(rand() * MOTIFS.length)];
  const half = (cols - 1) / 2;
  const period = 5 + Math.floor(rand() * 3); // 5..7 rows per repeat
  const band = 1 + Math.floor(rand() * 2);
  const cells: NaqshCell[][] = [];
  for (let r = 0; r < rows; r++) {
    const phase = r % period;
    const row: NaqshCell[] = new Array(cols).fill(0);
    for (let c = 0; c <= half; c++) {
      const d = half - c; // distance from the centre column
      let v: NaqshCell = 0;
      const m = Math.abs(phase - (period - 1) / 2);
      if (motif === 'diamond') v = Math.abs(d - (period - 1) / 2 + m) < 0.6 || d === 0 && phase === Math.floor(period / 2) ? 1 : 0;
      else if (motif === 'stairs') v = (d + phase) % period < band + 1 ? 1 : 0;
      else if (motif === 'zigzag') v = Math.abs(((d * 2 + phase) % (period * 2)) - period) < band + 0.5 ? 1 : 0;
      else v = (d % 3 === 0 && phase % 3 === 0) || (d % 3 === 1 && phase % 3 === 1 && d < half - 1) ? 1 : 0;
      if (v === 1 && rand() < 0.22) v = 2;
      row[c] = v; row[cols - 1 - c] = v;
    }
    // One gold thread runs through the centre of every repeat: the "signature" of the cloth.
    if (phase === Math.floor(period / 2)) row[half] = 3;
    // Edge selvedge in the accent colour.
    row[0] = row[cols - 1] = r % 2 === 0 ? 3 : 1;
    cells.push(row);
  }
  return { cols, rows, cells, motif };
}

/** A short seed from what defines an event: stable between web, share card and exports. */
export function eventSeed(parts: { id?: string; title?: string; country?: string; guests?: number; type?: string }): string {
  return [parts.id ?? '', (parts.title ?? '').trim(), parts.country ?? '', parts.guests ?? '', parts.type ?? ''].join('|');
}
