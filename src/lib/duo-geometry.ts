export type DuoRect = { x: number; y: number; width: number; height: number };
export type DuoGeometry = { width: number; height: number; divisions: DuoRect[] };
export type DuoLayout = 'single' | 'book' | 'stand';

/** Only a hinge inside this web view can divide its content. The native sidebar
 * may already occupy the other leaf of the window. */
export function duoLayout(geometry: DuoGeometry | undefined, fallbackBook: boolean, standing: boolean): DuoLayout {
  if (standing) return 'stand';
  if (!geometry) return fallbackBook ? 'book' : 'single';
  if (geometry.width <= 0 || geometry.height <= 0) return 'single';
  for (const r of geometry.divisions) {
    if (r.width <= 0 || r.height <= 0) continue;
    if (r.height > r.width && r.x > 0 && r.x + r.width < geometry.width) return 'book';
    if (r.width > r.height && r.y > 0 && r.y + r.height < geometry.height) return 'stand';
  }
  return 'single';
}
