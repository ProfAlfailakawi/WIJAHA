import React from 'react';
import { Link } from 'react-router-dom';
import { Gem, PersonStanding, Award, ClipboardList, ShieldCheck, Building2, CalendarClock, Camera, Mic, Radar, Radio, Shapes, Armchair } from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { useI18n } from '../../lib/i18n';
import { card, Page, ToolHero } from './ui';

const TOOLS = [
  { hue: '#8b5cf6', to: '/showcase', icon: Gem, ar: 'المعرض ثلاثي الأبعاد', en: '3D showcase', dAr: 'طاولة الطعام الرسمية والمنصة والأعلام بثلاثة أبعاد.', dEn: 'The formal place setting, podium and flags in 3D.' },
  { hue: '#0e7490', to: '/posture', icon: PersonStanding, ar: 'لغة الجسد ثلاثية الأبعاد', en: '3D body language', dAr: 'مجسم يدور بإصبعك: المصافحة والجلوس وجلسة المجلس وما يجب تجنبه.', dEn: 'A rotatable figure: handshake, seating, majlis posture and what to avoid.' },
  { hue: '#2563eb', to: '/event', icon: ClipboardList, ar: 'ملف الفعالية', en: 'Event file', dAr: 'أدخل فعاليتك مرة واحدة: دعوة وتقويم وجدول حي وفحص تعارض وجاهزية.', dEn: 'Enter your event once: invitation, calendar, live run sheet, clash check and readiness.' },
  { hue: '#a8834a', to: '/seating', icon: Armchair, ar: 'مولّد الجلوس', en: 'Seating studio', dAr: 'من قائمة ضيوف Excel إلى مخطط جلوس وبطاقات أسماء.', dEn: 'From an Excel guest list to a seating plan and name cards.' },
  { hue: '#b45309', to: '/occasions', icon: Radar, ar: 'رادار المناسبات', en: 'Occasions radar', dAr: 'أيام شركائك الوطنية والدينية مع تهنئة وتقويم.', dEn: 'Partners’ national and religious days with greetings and a calendar.' },
  { hue: '#be123c', to: '/live', icon: Radio, ar: 'وجاهة مباشر', en: 'Protocol LIVE', dAr: 'رفيق يوم الفعالية: جدول حي وأزرار للطوارئ.', dEn: 'Event-day companion: live run sheet and emergency buttons.' },
  { hue: '#7c3aed', to: '/voice', icon: Mic, ar: 'محاكاة صوتية', en: 'Voice simulation', dAr: 'تحدّث مع ضيف افتراضي (شيخ، سفير، غاضب) واحصل على تقييم.', dEn: 'Talk to a virtual guest (sheikh, ambassador, upset) and get feedback.' },
  { hue: '#0f766e', to: '/photo-check', icon: Camera, ar: 'افحص صورتي', en: 'Check my photo', dAr: 'قاعة أو طاولة أو منصة أو دعوة: قائمة فحص وتعليم الملاحظات على الصورة.', dEn: 'Hall, table, podium or invitation: a checklist with notes pinned on the photo.' },
  { hue: '#334155', to: '/org-protocol', icon: Building2, ar: 'بروتوكول مؤسستي', en: 'My organisation’s protocol', dAr: 'ارفع دليل مؤسستك واسأله، يبقى في جهازك.', dEn: 'Load your own manual and query it; it stays on your device.' },
  { hue: '#15803d', to: '/learn', icon: Award, ar: 'مسار التعلّم والشهادة', en: 'Learning path and certificate', dAr: 'ستة محاور واختبار، وشهادة قابلة للتحقق.', dEn: 'Six modules, an exam and a verifiable certificate.' },
  { hue: '#64748b', to: '/review', icon: ShieldCheck, ar: 'حالة مراجعة المحتوى', en: 'Content review status', dAr: 'ما اعتُمد وما بقي مسودة، بصدق.', dEn: 'What is approved and what is still draft, honestly.' },
  { hue: '#c2410c', to: '/visuals', icon: Shapes, ar: 'المرئيات', en: 'Visuals', dAr: 'مخططات وبطاقات مشاركة وخط زمني جاهزة للتصدير.', dEn: 'Plans, share cards and timelines ready to export.' },
];

export function ToolsHubPage() {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  return (
    <AppShell>
      <Page>
        <ToolHero
          icon={<CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />}
          kicker={ar ? 'الأدوات' : 'Tools'}
          title={ar ? 'أدوات وجاهة العملية' : 'WIJAHA practical tools'}
          sub={ar ? 'كلها مجانية وتعمل في متصفحك؛ بياناتك لا تغادر جهازك ما لم يُذكر خلاف ذلك.' : 'All free and running in your browser; your data stays on your device unless stated otherwise.'}
        />
        <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {TOOLS.map(({ hue, to, icon: Icon, ar: a, en, dAr, dEn }) => (
            <li key={to}>
              <Link to={to} style={{ '--tool': hue } as React.CSSProperties} className={`${card} wj-toolcard h-full block relative overflow-hidden transition-[transform,box-shadow] hover:-translate-y-0.5 hover:shadow-lg`} data-testid={`tool-${to.slice(1)}`}>
                <Icon className="wj-toolcard-motif" aria-hidden="true" strokeWidth={1} />
                <span className="wj-toolcard-icon mb-3" aria-hidden="true"><Icon className="w-6 h-6" /></span>
                <h2 className="text-lg font-bold text-[var(--ink)]">{ar ? a : en}</h2>
                <p className="mt-1 text-sm text-[var(--ink-2)] leading-relaxed">{ar ? dAr : dEn}</p>
              </Link>
            </li>
          ))}
        </ul>
      </Page>
    </AppShell>
  );
}
