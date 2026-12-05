import { Link } from 'react-router-dom';
import {
  Armchair, Award, Building2, Camera, ClipboardCheck, ClipboardList, Gem, Mic, PersonStanding, Radar, Radio, Shapes, ShieldCheck,
} from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { useI18n } from '../../lib/i18n';
import { Page } from './ui';

/** Every studio and tool, as an icon and a title (phase 3: no descriptions). */
const TOOLS = [
  { to: '/seating', icon: Armchair, ar: 'الجلوس', en: 'Seating' },
  { to: '/visuals', icon: Shapes, ar: 'المرئيات', en: 'Visuals' },
  { to: '/showcase', icon: Gem, ar: 'المعرض', en: '3D showcase' },
  { to: '/posture', icon: PersonStanding, ar: 'لغة الجسد', en: 'Body language' },
  { to: '/live', icon: Radio, ar: 'وجاهة مباشر', en: 'Protocol LIVE' },
  { to: '/voice', icon: Mic, ar: 'محاكاة صوتية', en: 'Voice practice' },
  { to: '/photo-check', icon: Camera, ar: 'فحص الصورة', en: 'Photo check' },
  { to: '/event', icon: ClipboardList, ar: 'ملف الفعالية', en: 'Event file' },
  { to: '/org-protocol', icon: Building2, ar: 'بروتوكول المؤسسة', en: 'Org protocol' },
  { to: '/occasions', icon: Radar, ar: 'رادار المناسبات', en: 'Occasions' },
  { to: '/learn', icon: Award, ar: 'التعلّم', en: 'Learning' },
  { to: '/check', icon: ClipboardCheck, ar: 'فحص الخطة', en: 'Plan check' },
  { to: '/review', icon: ShieldCheck, ar: 'حالة المراجعة', en: 'Review status' },
];

export function ToolsHubPage() {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  return (
    <AppShell>
      <Page>
        <h1 className="text-3xl sm:text-4xl text-[var(--ink)]">{ar ? 'الأدوات' : 'Tools'}</h1>
        <ul className="wj-toolgrid">
          {TOOLS.map(({ to, icon: Icon, ar: a, en }) => (
            <li key={to}>
              <Link to={to} className="wj-toolcard" data-testid={`tool-${to.slice(1)}`}>
                <span className="wj-toolcard-icon" aria-hidden="true"><Icon className="w-6 h-6" strokeWidth={1.5} /></span>
                <span className="wj-toolcard-name">{ar ? a : en}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Page>
    </AppShell>
  );
}
