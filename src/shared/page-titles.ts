/**
 * One table for the app's addresses: the page title of each route (Arabic first) and which paths exist at all.
 * The server uses it for the real <title> and for a true 404 status on unknown paths; the client keeps the title in
 * step while people move around. Keep it in step with the <Route> list in src/App.tsx.
 */
const SITE = 'وجاهة';

interface RouteTitle {
  re: RegExp;
  ar: string;
  en: string;
}

const ROUTES: RouteTitle[] = [
  { re: /^\/$/, ar: '', en: '' },
  { re: /^\/explore$/, ar: 'اكتشف', en: 'Explore' },
  { re: /^\/r\/[^/]+$/, ar: 'نتيجة السؤال', en: 'Your answer' },
  { re: /^\/projects$/, ar: 'مشاريعي', en: 'My projects' },
  { re: /^\/projects\/[^/]+$/, ar: 'مساحة المشروع', en: 'Project' },
  { re: /^\/projects\/[^/]+\/book$/, ar: 'سجل الضيوف', en: 'Guestbook' },
  { re: /^\/share\/[^/]+$/, ar: 'مشروع مشترك', en: 'Shared project' },
  { re: /^\/visuals$/, ar: 'المكتبة المرئية', en: 'Visual library' },
  { re: /^\/seating$/, ar: 'مولّد الجلوس', en: 'Seating generator' },
  { re: /^\/occasions$/, ar: 'رادار المناسبات', en: 'Occasion radar' },
  { re: /^\/tools$/, ar: 'الأدوات', en: 'Tools' },
  { re: /^\/showcase$/, ar: 'المعرض', en: 'Showcase' },
  { re: /^\/posture$/, ar: 'الوضعية ثلاثية الأبعاد', en: '3D posture' },
  { re: /^\/tent$/, ar: 'بطاقة الاسم', en: 'Place card' },
  { re: /^\/event$/, ar: 'ملف الفعالية', en: 'Event file' },
  { re: /^\/review$/, ar: 'حالة المراجعة', en: 'Review status' },
  { re: /^\/live$/, ar: 'رفيق يوم الفعالية', en: 'Event-day companion' },
  { re: /^\/voice$/, ar: 'المحاكاة الصوتية', en: 'Voice simulation' },
  { re: /^\/photo-check$/, ar: 'فحص الصورة', en: 'Photo check' },
  { re: /^\/org-protocol$/, ar: 'دليل المؤسسة', en: 'Organization manual' },
  { re: /^\/learn$/, ar: 'التعلّم', en: 'Learn' },
  { re: /^\/verify(\/[^/]+)?$/, ar: 'التحقق من الشهادة', en: 'Verify a certificate' },
  { re: /^\/practice$/, ar: 'المحاكاة', en: 'Practice' },
  { re: /^\/practice\/report\/[^/]+$/, ar: 'تقرير المحاكاة', en: 'Practice report' },
  { re: /^\/practice\/[^/]+$/, ar: 'سيناريو محاكاة', en: 'Practice scenario' },
  { re: /^\/check$/, ar: 'افحص خطتي', en: 'Check my plan' },
  { re: /^\/experts$/, ar: 'الخبراء', en: 'Experts' },
  { re: /^\/experts\/[^/]+$/, ar: 'ملف الخبير', en: 'Expert' },
  { re: /^\/request\/[^/]+$/, ar: 'طلب خدمة', en: 'Service request' },
  { re: /^\/pricing$/, ar: 'الأسعار', en: 'Pricing' },
  { re: /^\/account$/, ar: 'حسابي', en: 'My account' },
  { re: /^\/org$/, ar: 'المؤسسة', en: 'Organization' },
  { re: /^\/invite\/[^/]+$/, ar: 'دعوة إلى مؤسسة', en: 'Invitation' },
  { re: /^\/auth\/native$/, ar: 'تسجيل الدخول', en: 'Sign in' },
  { re: /^\/about$/, ar: 'عن وجاهة', en: 'About' },
  { re: /^\/methodology$/, ar: 'المنهجية', en: 'Methodology' },
  { re: /^\/legal\/terms$/, ar: 'الشروط', en: 'Terms' },
  { re: /^\/legal\/privacy$/, ar: 'الخصوصية', en: 'Privacy' },
  { re: /^\/legal\/disclaimer$/, ar: 'إخلاء المسؤولية', en: 'Disclaimer' },
  { re: /^\/legal\/delete-account$/, ar: 'حذف الحساب', en: 'Delete account' },
  { re: /^\/dev\/components$/, ar: 'المكوّنات', en: 'Components' },
  { re: /^\/admin(\/.*)?$/, ar: 'الإدارة', en: 'Admin' },
  { re: /^\/(ar|en)(\/.*)?$/, ar: '', en: '' },
];

export const DEFAULT_TITLE = 'وجاهة | WIJAHA — اكتب مناسبتك، ونجهّز لك الباقي';

function normalise(path: string): string {
  const clean = (path.split(/[?#]/)[0] || '/').replace(/\/{2,}/g, '/');
  return clean.length > 1 ? clean.replace(/\/+$/, '') : '/';
}

/** True when the path is one of the app's own pages (the catch-all page of the app counts as unknown). */
export function isKnownRoute(path: string): boolean {
  const p = normalise(path);
  return ROUTES.some((r) => r.re.test(p));
}

export function pageTitleFor(path: string, locale: 'ar' | 'en' = 'ar'): string {
  const p = normalise(path);
  const hit = ROUTES.find((r) => r.re.test(p));
  if (!hit) return locale === 'ar' ? `الصفحة غير موجودة | ${SITE}` : 'Page not found | WIJAHA';
  const part = locale === 'ar' ? hit.ar : hit.en;
  if (!part) return DEFAULT_TITLE;
  return locale === 'ar' ? `${part} | ${SITE} WIJAHA` : `${part} | WIJAHA`;
}
