import React from 'react';
import { BadgeCheck, Hourglass } from 'lucide-react';

import { AppShell } from '../../components/layout/AppShell';
import { useI18n } from '../../lib/i18n';
import '../../design/stage.css';
import { Page, ToolHero } from './ui';

type Status = 'approved' | 'draft';
const ROWS: Array<{ ar: string; en: string; status: Status; noteAr: string; noteEn: string }> = [
  { ar: 'قواعد المعرفة في نتائج البحث', en: 'Knowledge rules behind search results', status: 'approved', noteAr: 'اعتمدها مالك المنصة بصفته الخبير، ولكل قاعدة سجل مراجعة ومصادر. لم تراجعها جهة خارجية مستقلة.', noteEn: 'Approved by the platform owner acting as the expert, each with a review record and sources. Not reviewed by an independent external party.' },
  { ar: 'أسئلة الاختبار والمحاور (التعلّم والشهادة)', en: 'Exam questions and modules (learning and certificate)', status: 'draft', noteAr: 'مسودة كتبتها أداة ذكاء اصطناعي، تنتظر مراجعة خبير بروتوكول.', noteEn: 'AI-drafted, awaiting review by a protocol expert.' },
  { ar: 'خطوات الطوارئ وقوالب جداول الفعاليات (وجاهة مباشر)', en: 'Emergency steps and run-sheet templates (Protocol LIVE)', status: 'draft', noteAr: 'مسودة تنتظر مراجعة خبير؛ تُعرض كإرشاد استرشادي.', noteEn: 'Draft awaiting expert review; shown as advisory guidance.' },
  { ar: 'ترتيب الأسبقية في مولّد الجلوس', en: 'Precedence ordering in the seating studio', status: 'draft', noteAr: 'اقتراح قائم على الألقاب، ويجب تأكيده مع مراسم الجهة المضيفة.', noteEn: 'A title-based suggestion; must be confirmed with the host’s protocol office.' },
  { ar: 'مناسبات الرادار وتواريخها', en: 'Radar occasions and their dates', status: 'draft', noteAr: 'التواريخ الهجرية تقريبية وتاريخ واحد للجزائر لم يُتحقق منه.', noteEn: 'Hijri dates are approximate and one Algerian date is unverified.' },
  { ar: 'قوائم فحص الصور وشخصيات المحاكاة', en: 'Photo checklists and simulation personas', status: 'draft', noteAr: 'مسودة تنتظر مراجعة خبير.', noteEn: 'Draft awaiting expert review.' },
];

export function ReviewPage() {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  return (
    <AppShell>
      <Page>
        <ToolHero title={ar ? 'حالة مراجعة المحتوى' : 'Content review status'} />
        <ul className="space-y-3" data-testid="review-list">
          {ROWS.map((r) => (
            <li key={r.en} className="wj-status-row" data-s={r.status}>
              <span className="wj-status-seal" aria-hidden="true">
                {r.status === 'approved' ? <BadgeCheck className="w-6 h-6" /> : <Hourglass className="w-6 h-6" />}
              </span>
              <div className="min-w-0 space-y-1">
                <span className="wj-status-tag">{r.status === 'approved' ? (ar ? 'معتمد' : 'Approved') : ar ? 'قيد المراجعة' : 'Under review'}</span>
                <h2 className="font-bold text-[var(--ink)]">{ar ? r.ar : r.en}</h2>
                <p className="text-[var(--ink-2)]">{ar ? r.noteAr : r.noteEn}</p>
              </div>
            </li>
          ))}
        </ul>
      </Page>
    </AppShell>
  );
}
