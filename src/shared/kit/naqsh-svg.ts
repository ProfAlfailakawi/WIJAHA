/**
 * «نقشة المناسبة» as a plain SVG string with LITERAL colours (no CSS variables): safe for print, PNG/SVG export
 * and standalone files, where the page's stylesheet does not exist.
 */
import { buildNaqsh } from '../naqsh';
import { toneFor } from '../design/country-tone';

export type NaqshPalette = { a: string; b: string; gold: string; ground: string | null };
export const PAPER_PALETTE = (iso?: string | null): NaqshPalette => ({ a: '#0F1B33', b: toneFor(iso).light, gold: 'url(#FOIL)', ground: null });
export const NAVY_PALETTE = (iso?: string | null): NaqshPalette => ({ a: '#FFFDF8', b: toneFor(iso).dark, gold: '#E2C07A', ground: null });
export const SCREEN_PALETTE = (dark: boolean, iso?: string | null): NaqshPalette => dark
  ? { a: '#F2ECE0', b: toneFor(iso).dark, gold: '#C9A66B', ground: '#172442' }
  : { a: '#0F1B33', b: toneFor(iso).light, gold: '#A8834A', ground: '#EFE8DA' };

let uid = 0;
export const foilDefs = (id: string) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#A8834A"/><stop offset=".45" stop-color="#F0D9A0"/><stop offset=".6" stop-color="#E2C07A"/><stop offset="1" stop-color="#A8834A"/></linearGradient>`;

/**
 * A cloth of any width: one sadu tile (the seed's 13-column weave without its selvedge) repeated across `cols`,
 * with the selvedge thread kept at both outer edges. Wide bands therefore stay rich instead of showing one lonely motif.
 */
export function naqshGrid(seed: string, cols: number, rows: number): number[][] {
  const spec = buildNaqsh(seed, { cols: 13, rows });
  const tile = 11;
  return spec.cells.map((row, r) => {
    const out: number[] = [];
    for (let c = 0; c < cols; c++) out.push(c === 0 || c === cols - 1 ? row[0] : row[1 + ((c - 1) % tile)]);
    return out;
  });
}

/** Rects only (no <svg>): `cols` odd, squares of side `cell`, drawn at x0,y0. progress weaves rows from the bottom. */
export function naqshRects(seed: string, cols: number, rows: number, cell: number, pal: NaqshPalette, o: { x0?: number; y0?: number; progress?: number; foil?: string } = {}): string {
  const spec = { rows, cells: naqshGrid(seed, cols, rows) };
  const woven = Math.max(0, Math.min(1, o.progress ?? 1)) * spec.rows;
  const gold = pal.gold.replace('FOIL', o.foil ?? 'FOIL');
  const x0 = o.x0 ?? 0, y0 = o.y0 ?? 0, pad = cell * 0.04, s = cell - pad * 2;
  let out = '';
  spec.cells.forEach((row, r) => {
    const op = Math.max(0, Math.min(1, woven - (spec.rows - 1 - r)));
    if (op <= 0) return;
    row.forEach((v, c) => {
      if (!v) return;
      const fill = v === 1 ? pal.a : v === 2 ? pal.b : gold;
      const opacity = (v === 1 ? 0.9 : 1) * op;
      out += `<rect x="${(x0 + c * cell + pad).toFixed(2)}" y="${(y0 + r * cell + pad).toFixed(2)}" width="${s.toFixed(2)}" height="${s.toFixed(2)}" fill="${fill}"${opacity < 1 ? ` opacity="${opacity.toFixed(2)}"` : ''}/>`;
    });
  });
  return out;
}

export function naqshSvgString(seed: string, o: { cols?: number; rows?: number; cell?: number; progress?: number; iso?: string | null; palette?: NaqshPalette } = {}): string {
  const cols = o.cols && o.cols % 2 ? o.cols : 13, rows = o.rows ?? 12, cell = o.cell ?? 10;
  const pal = o.palette ?? PAPER_PALETTE(o.iso);
  const id = `wjfoil${++uid}`;
  const w = cols * cell, h = rows * cell;
  const bg = pal.ground ? `<rect width="${w}" height="${h}" fill="${pal.ground}"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><defs>${foilDefs(id)}</defs>${bg}${naqshRects(seed, cols, rows, cell, pal, { progress: o.progress, foil: id })}</svg>`;
}

/**
 * A framed border (units = mm): four woven strips around a w x h rectangle, with a gold double rule inside.
 * Used by every sheet of the printed kit so they read as one set.
 */
export function naqshFrameSvg(seed: string, w: number, h: number, o: { iso?: string | null; band?: number; rule?: boolean } = {}): string {
  const rows = Math.max(4, o.band ?? 4);
  const odd = (n: number) => (Math.round(n) % 2 ? Math.round(n) : Math.round(n) + 1);
  const hc = odd(w / 1.3), ch = w / hc, t = rows * ch;
  const L = h - 2 * t, vc = odd(L / ch), cv = L / vc;
  const id = `wjfoilf${++uid}`;
  const pal = PAPER_PALETTE(o.iso);
  const hs = naqshRects(seed, hc, rows, ch, pal, { foil: id });
  const vs = naqshRects(seed + '|v', vc, rows, cv, pal, { foil: id });
  const tv = rows * cv;
  const inset = Math.max(t, tv) + 2.2;
  const rule = o.rule === false ? '' :
    `<rect x="${inset}" y="${inset}" width="${w - inset * 2}" height="${h - inset * 2}" fill="none" stroke="url(#${id})" stroke-width=".55"/>`
    + `<rect x="${inset + 1.3}" y="${inset + 1.3}" width="${w - (inset + 1.3) * 2}" height="${h - (inset + 1.3) * 2}" fill="none" stroke="url(#${id})" stroke-width=".2"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}mm" height="${h}mm"><defs>${foilDefs(id)}</defs>`
    + `<g>${hs}</g><g transform="translate(0 ${h - t})">${hs}</g>`
    + `<g transform="translate(${tv} ${t}) rotate(90)">${vs}</g>`
    + `<g transform="translate(${w} ${t}) rotate(90)">${vs}</g>${rule}</svg>`;
}
