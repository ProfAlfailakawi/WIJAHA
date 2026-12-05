import { useMemo, useRef, useState } from 'react';
import { ImageDown, Share2 } from 'lucide-react';
import type { WijahaResult } from '../../shared/types';
import { downloadPng, shareOrDownloadPng } from './export.ts';
import { PlaceSetting } from './PlaceSetting';
import { ReceptionPath, type PathVariant } from './ReceptionPath';
import { ACCENTS, ShareCard, type CardAccent } from './ShareCard';
import { pointsFromResult } from '../../shared/visuals/card-points.ts';
import { tr } from './svg-kit.tsx';

const GULF = /الكويت|السعود|الإمارات|الامارات|قطر|البحرين|عُمان|عمان|الخليج|Kuwait|Saudi|Emirates|UAE|Qatar|Bahrain|Oman|Gulf/i;

const KICKER: Record<string, { ar: string; en: string }> = {
  delegation_visit_host: { ar: 'استقبال الوفود', en: 'Hosting delegations' },
  hosting_hospitality: { ar: 'الضيافة الرسمية', en: 'Official hospitality' },
  gift_question: { ar: 'الهدايا الرسمية', en: 'Official gifts' },
  greeting_titles: { ar: 'الألقاب والمخاطبة', en: 'Titles & address' },
  dress_code: { ar: 'اللباس الرسمي', en: 'Dress code' },
  seating_precedence: { ar: 'الجلوس والأسبقية', en: 'Seating & precedence' },
  cultural_briefing: { ar: 'ثقافة الأعمال', en: 'Business culture' },
  dining_etiquette: { ar: 'آداب المائدة', en: 'Dining etiquette' },
  business_trip_abroad: { ar: 'زيارة عمل', en: 'Business trip' },
  formal_invitation: { ar: 'الدعوات الرسمية', en: 'Formal invitations' },
};

/** Which visual aids suit this result (they open from dashboard tiles). */
export function visualAids(result: WijahaResult): { path: boolean; table: boolean; variant: PathVariant } {
  const gulf = result.context.some((c) => GULF.test(c.label));
  return {
    variant: gulf ? 'majlis' : 'delegation',
    path: result.intent === 'delegation_visit_host' || result.intent === 'hosting_hospitality',
    table: result.intent === 'dining_etiquette' || result.intent === 'hosting_hospitality',
  };
}

export function ReceptionPathAid({ result, locale, onInspectRule }: { result: WijahaResult; locale: string; onInspectRule?: (id: string) => void }) {
  return <ReceptionPath variant={visualAids(result).variant} locale={locale} onRuleClick={onInspectRule} />;
}

export function PlaceSettingAid({ locale, onInspectRule }: { locale: string; onInspectRule?: (id: string) => void }) {
  return <PlaceSetting locale={locale} onRuleClick={onInspectRule} />;
}

/** The shareable card: five points as a PNG for WhatsApp and Instagram. */
export function ShareCardPanel({ result, locale }: { result: WijahaResult; locale: string }) {
  const [accent, setAccent] = useState<CardAccent>('gold');
  const cardRef = useRef<SVGSVGElement>(null);
  const [busy, setBusy] = useState(false);
  const points = useMemo(() => pointsFromResult(result), [result]);
  const kicker = tr(locale, (KICKER[result.intent] ?? { ar: 'دليل سريع', en: 'Quick guide' }).ar, (KICKER[result.intent] ?? { ar: 'دليل سريع', en: 'Quick guide' }).en);

  const run = async (fn: (svg: SVGSVGElement) => Promise<unknown>) => {
    if (!cardRef.current) return;
    setBusy(true);
    try {
      await fn(cardRef.current);
    } finally {
      setBusy(false);
    }
  };
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator;
  const btn = 'min-h-[44px] inline-flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-4 text-sm font-bold text-[var(--ink)] hover:bg-[var(--surface-2)] disabled:opacity-50 cursor-pointer';

  return (
    <div className="space-y-4">
      <div className="rounded-2xl overflow-hidden border border-[var(--line)] max-w-[400px] mx-auto">
        <ShareCard ref={cardRef} locale={locale} kicker={kicker} title={result.title} points={points} accent={accent} />
      </div>
      <div className="flex flex-wrap justify-center gap-2" role="radiogroup" aria-label={tr(locale, 'اللون', 'Accent')}>
        {(Object.keys(ACCENTS) as CardAccent[]).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={accent === k}
            onClick={() => setAccent(k)}
            className={`min-h-[44px] inline-flex items-center gap-2 rounded-full border px-4 text-sm cursor-pointer ${accent === k ? 'bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)]' : 'bg-[var(--bg)] text-[var(--ink-2)] border-[var(--line)]'}`}
          >
            <span className="w-3 h-3 rounded-full" style={{ background: ACCENTS[k].main }} aria-hidden="true" />
            {tr(locale, ACCENTS[k].name.ar, ACCENTS[k].name.en)}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className={btn} disabled={busy} onClick={() => run((s) => downloadPng(s, 'wijaha-card', 1))} data-testid="card-png">
          <ImageDown className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
          {tr(locale, 'حمّل PNG', 'Download PNG')}
        </button>
        {canShare && (
          <button type="button" className={btn} disabled={busy} onClick={() => run((s) => shareOrDownloadPng(s, 'wijaha-card', result.title, 1))}>
            <Share2 className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
            {tr(locale, 'مشاركة', 'Share')}
          </button>
        )}
      </div>
    </div>
  );
}
