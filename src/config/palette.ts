/**
 * The fixed illustration palette — the only place (with the :root block of src/index.css) where colour values are written.
 *
 * Interface colours change with the theme and live as CSS variables (--bg, --ink, --gold …) in src/index.css.
 * Drawings (seating plans, flags, the 3D scenes, the certificate) keep the same colours in both themes; they use
 * these twelve values: in the DOM as var(--fx-*), and here for canvas and three.js, which cannot read CSS variables.
 * src/shared/palette.test.ts keeps both copies identical.
 */
export const FX = {
  navy: '#0F1B33',
  'navy-2': '#22345F',
  gold: '#E2C07A',
  'gold-deep': '#A8834A',
  ivory: '#FFFDF8',
  cream: '#F6E7C1',
  sand: '#E9DFCA',
  taupe: '#C9B383',
  slate: '#7B8497',
  green: '#2B6548',
  red: '#8F2F2A',
  wood: '#7A4D26',
} as const;

export type FxName = keyof typeof FX;

/** The same palette as numbers, for three.js materials and lights. */
export const FXN = Object.fromEntries(
  Object.entries(FX).map(([k, v]) => [k, parseInt(v.slice(1), 16)]),
) as Record<FxName, number>;

/** A palette colour at the given opacity, for canvas strokes and fills. */
export function alpha(hexColour: string, a: number): string {
  const n = parseInt(hexColour.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/**
 * Browser chrome colour (<meta name="theme-color">) for each appearance: the page background --bg of that mode in
 * src/index.css. index.html writes the same two values before first paint; src/shared/palette.test.ts checks all three agree.
 */
export const THEME_COLORS = { light: '#F5F0E6', dark: '#0B1324' } as const;
