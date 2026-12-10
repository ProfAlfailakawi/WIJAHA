import React, { forwardRef } from 'react';
import { tr } from './svg-kit.tsx';

export interface CardPerson {
  rank: number;
  name: string;
  title: string;
}

export const CARDS_PER_PAGE = 8;
export const PAGE_W = 794;
export const PAGE_H = 1123;

const isArabic = (s: string) => /[؀-ۿ]/.test(s);
const FONT = "Alexandria, 'IBM Plex Sans Arabic', 'Noto Sans Arabic', 'Segoe UI', Tahoma, sans-serif";

/** At most two balanced lines, broken between words; only an extreme name is ellipsised. */
export function cardLines(text: string, perLine: number): string[] {
  const t = text.trim().replace(/\s+/g, ' ');
  if (t.length <= perLine) return t ? [t] : [];
  const words = t.split(' ');
  let first = t;
  let second = '';
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ');
    const b = words.slice(i).join(' ');
    if (Math.max(a.length, b.length) < Math.max(first.length, second.length)) { first = a; second = b; }
  }
  const max = Math.round(perLine * 1.35);
  const clip = (s: string) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
  return second ? [clip(first), clip(second)] : [clip(first)];
}

function Face({ person, cx, cy, w, h, locale }: { person: CardPerson; cx: number; cy: number; w: number; h: number; locale: string }) {
  const names = cardLines(person.name, 24);
  const titles = cardLines(person.title, 40);
  const longest = Math.max(...names.map((n) => n.length), 0);
  const nameSize = names.length > 1 ? (longest > 24 ? 17 : 19) : longest > 18 ? 25 : 31;
  const dirOf = (s: string) => (isArabic(s) ? 'rtl' : 'ltr');
  return (
    <g>
      {names.map((n, i) => (
        <text key={i} x={cx} y={names.length > 1 ? cy - h * 0.23 + i * h * 0.19 : cy - h * 0.08} textAnchor="middle" fontSize={nameSize} fontWeight="700" fill="var(--fx-navy)" style={{ direction: dirOf(n), unicodeBidi: 'plaintext' }}>
          {n}
        </text>
      ))}
      {titles.map((t, i) => (
        <text key={i} x={cx} y={cy + h * (titles.length > 1 ? 0.09 + i * 0.11 : names.length > 1 ? 0.15 : 0.1)} textAnchor="middle" fontSize={titles.length > 1 ? 13 : 17} fill="var(--fx-navy-2)" style={{ direction: dirOf(t), unicodeBidi: 'plaintext' }}>
          {t}
        </text>
      ))}
      <line x1={cx - w * 0.22} y1={cy + h * 0.23} x2={cx + w * 0.22} y2={cy + h * 0.23} stroke="var(--fx-gold)" strokeWidth="1.6" />
      <text x={cx} y={cy + h * 0.36} textAnchor="middle" fontSize="12" letterSpacing="3" fill="var(--fx-gold-deep)" style={{ direction: 'ltr' }}>
        {tr(locale, 'وجاهة', 'WIJAHA')} · {person.rank}
      </text>
    </g>
  );
}

/** One A4 page of eight folding table cards (two columns, four rows) with cut and fold guides. */
export const NameCardPage = forwardRef<SVGSVGElement, { people: CardPerson[]; locale: string; page: number; pages: number }>(function NameCardPage(
  { people, locale, page, pages },
  ref,
) {
  const w = 340;
  const h = 236;
  const gapX = 24;
  const gapY = 20;
  const left = (PAGE_W - (2 * w + gapX)) / 2;
  const top = 52;
  return (
    <svg ref={ref} viewBox={`0 0 ${PAGE_W} ${PAGE_H}`} role="img" aria-label={tr(locale, `بطاقات الأسماء، صفحة ${page} من ${pages}`, `Name cards, page ${page} of ${pages}`)} className="w-full h-auto bg-[var(--fx-ivory)]" style={{ fontFamily: FONT, direction: locale === 'ar' ? 'rtl' : 'ltr' }}>
      <rect width={PAGE_W} height={PAGE_H} fill="var(--fx-ivory)" />
      {people.map((p, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const x = left + col * (w + gapX);
        const y = top + row * (h + gapY);
        const midY = y + h / 2;
        return (
          <g key={`${p.rank}-${i}`}>
            <rect x={x} y={y} width={w} height={h} rx="10" fill="var(--fx-ivory)" stroke="var(--fx-slate)" strokeWidth="1" strokeDasharray="5 4" />
            <rect x={x + 9} y={y + 9} width={w - 18} height={h - 18} rx="7" fill="none" stroke="var(--fx-gold)" strokeWidth="1.4" />
            <line x1={x + 6} y1={midY} x2={x + w - 6} y2={midY} stroke="var(--fx-gold)" strokeWidth="1" strokeDasharray="2 5" />
            {/* back face: upside down in the upper half so both sides read once folded */}
            <g transform={`rotate(180 ${x + w / 2} ${y + h / 4})`}>
              <Face person={p} cx={x + w / 2} cy={y + h / 4} w={w} h={h / 2} locale={locale} />
            </g>
            <Face person={p} cx={x + w / 2} cy={y + (3 * h) / 4} w={w} h={h / 2} locale={locale} />
          </g>
        );
      })}
      <text x={PAGE_W / 2} y={PAGE_H - 22} textAnchor="middle" fontSize="11" fill="var(--fx-slate)" style={{ direction: 'ltr' }}>
        wijaha.web.app · {page}/{pages}
      </text>
    </svg>
  );
});
