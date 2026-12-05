import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, Images, Info, Layers } from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { Sheet } from '../../components/ui/Sheet';
import { ShowcaseViewer, type ShowcaseHandle } from '../../components/three/ShowcaseViewer';
import { downloadBlob } from '../../components/visuals/export.ts';
import type { ShowcaseKind } from '../../components/three/showcase.ts';
import { useI18n } from '../../lib/i18n';
import { TableBuild } from '../../components/visuals/TableBuild';
import { btn, card, Page, ToolHero } from './ui';

const SCENES: Record<ShowcaseKind, { ar: string; en: string; pointsAr: string[]; pointsEn: string[] }> = {
  table: {
    ar: 'طاولة الطعام الرسمية', en: 'Formal place setting',
    pointsAr: ['الأدوات من الخارج إلى الداخل بترتيب الأطباق: الشوكات على اليسار والسكين والملعقة على اليمين.', 'الكؤوس أعلى السكين من جهة اليمين: كأس الماء ثم كأس المشروب.', 'طبق الخبز الجانبي على اليسار، وبطاقة الاسم أمام الضيف.', 'المنديل مرتب فوق الطبق، والإضاءة بالشموع لا تحجب النظر.'],
    pointsEn: ['Cutlery laid outside-in by course: forks on the left, knife and spoon on the right.', 'Glasses above the knife on the right: water first, then the other glass.', 'Bread plate on the left, place card in front of the guest.', 'The napkin sits on the plate and the candle does not block sightlines.'],
  },
  podium: {
    ar: 'المنصة والأعلام', en: 'Podium and flags',
    pointsAr: ['الأعلام بارتفاع وحجم واحد، ومتماثلة على جانبي المنصة.', 'المنصة في الوسط وخلفها شعار الجهة، ومقاعد الصف الأول محجوزة ببطاقات أسماء مرقّمة.', 'ممر واضح من المدخل إلى المنصة.', 'الأعلام هنا ألوان تجريدية للتوضيح وليست أعلام دول.'],
    pointsEn: ['Flags of equal height and size, symmetric on both sides of the podium.', 'Podium at the centre with the organisation’s logo behind it; the front row is reserved with numbered name cards.', 'A clear aisle from the entrance to the podium.', 'The flags here are abstract colours for illustration, not real states’ flags.'],
  },
};

export function ShowcasePage() {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const [kind, setKind] = useState<ShowcaseKind>('table');
  const [unsupported, setUnsupported] = useState(false);
  const ref = useRef<ShowcaseHandle>(null);
  const [panel, setPanel] = useState<'none' | 'points' | 'build'>('none');
  const s = SCENES[kind];

  return (
    <AppShell>
      <Page>
        <ToolHero title={ar ? 'الطاولة والمنصة كما هي في الواقع' : 'The table and the podium, as in real life'} />
        <div className="wj-tool-grid">
          <section className={`${card} space-y-3`}>
            <div className="flex flex-wrap gap-2" role="group" aria-label={ar ? 'المشهد' : 'Scene'}>
              {(['table', 'podium'] as ShowcaseKind[]).map((k) => (
                <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setUnsupported(false); setKind(k); }} data-testid={`scene-${k}`} className={`min-h-[44px] rounded-xl border px-4 text-sm font-bold cursor-pointer ${kind === k ? 'bg-[var(--primary)] text-[var(--bg)] border-[var(--primary)]' : 'bg-[var(--surface)] text-[var(--ink)] border-[var(--line)]'}`}>
                  {ar ? SCENES[k].ar : SCENES[k].en}
                </button>
              ))}
            </div>
            {unsupported ? (
              <p role="alert" className="rounded-2xl border border-[var(--danger)] p-4 text-[var(--ink)]" data-testid="showcase-fallback">{ar ? 'جهازك لا يدعم العرض ثلاثي الأبعاد؛ استخدم صفحة المرئيات.' : 'Your device does not support 3D; use the Visuals page.'}</p>
            ) : (
              <ShowcaseViewer key={kind} ref={ref} kind={kind} ariaLabel={ar ? 'مشهد ثلاثي الأبعاد' : '3D scene'} onUnsupported={() => setUnsupported(true)} />
            )}
            <button type="button" className={btn} disabled={unsupported} onClick={() => void ref.current?.snapshot().then((b) => downloadBlob(b, `wijaha-${kind}-3d.png`))} data-testid="showcase-png">
              <Camera className="w-4 h-4" aria-hidden="true" />
              {ar ? 'حفظ لقطة PNG' : 'Save PNG snapshot'}
            </button>
          </section>
          <aside className={`${card} space-y-4`} aria-live="polite">
            <h2 className="text-xl font-bold text-[var(--ink)]">{ar ? s.ar : s.en}</h2>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btn} onClick={() => setPanel('points')} data-testid="showcase-points">
                <Info className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
                {ar ? 'القواعد' : 'Rules'}
              </button>
              <button type="button" className={btn} onClick={() => setPanel('build')} data-testid="showcase-build">
                <Layers className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
                {ar ? 'خطوة بخطوة' : 'Step by step'}
              </button>
              <Link to="/visuals" className={btn}>
                <Images className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
                {ar ? 'المرئيات' : 'Visuals'}
              </Link>
            </div>
          </aside>
        </div>
        <Sheet open={panel === 'points'} onClose={() => setPanel('none')} title={ar ? s.ar : s.en} id="sc-points">
          <ul className="list-disc ps-5 space-y-2 text-[var(--ink)] leading-relaxed">
            {(ar ? s.pointsAr : s.pointsEn).map((p) => <li key={p}>{p}</li>)}
          </ul>
          <p className="mt-4 text-sm text-[var(--ink-3)]">{ar ? 'مبسّط للتوضيح؛ مسودة تنتظر مراجعة خبير.' : 'Simplified; a draft awaiting expert review.'}</p>
        </Sheet>
        <Sheet open={panel === 'build'} onClose={() => setPanel('none')} title={ar ? 'خطوة بخطوة' : 'Step by step'} id="sc-build">
          <TableBuild ar={ar} />
        </Sheet>
      </Page>
    </AppShell>
  );
}
