/** Human words for the internal codes the server stores (roles, plans, intents) and Arabic counts. Never show a raw code. */
type Loc = 'ar' | 'en';

const ORG_ROLES: Record<string, [string, string]> = {
  org_owner: ['مالك المؤسسة', 'Owner'],
  org_admin: ['مشرف', 'Admin'],
  member: ['عضو', 'Member'],
  viewer: ['مطّلع', 'Viewer'],
};

const PLATFORM_ROLES: Record<string, [string, string]> = {
  user: ['مستخدم', 'User'],
  platform_admin: ['مدير المنصة', 'Platform admin'],
  senior_reviewer: ['مراجع أول', 'Senior reviewer'],
  content_editor: ['محرر محتوى', 'Content editor'],
  expert: ['خبير', 'Expert'],
};

const PLANS: Record<string, [string, string]> = {
  free: ['المجانية', 'Free'],
  pro: ['المحترف', 'Pro'],
  team: ['الفريق', 'Team'],
  enterprise: ['المؤسسات', 'Enterprise'],
  academy: ['الأكاديمية', 'Academy'],
};

const INTENTS: Record<string, [string, string]> = {
  etiquette_personal: ['الإتيكيت الشخصي', 'Personal etiquette'],
  dining_etiquette: ['آداب المائدة', 'Dining etiquette'],
  dress_code: ['اللباس الرسمي', 'Dress code'],
  hosting_hospitality: ['الضيافة الرسمية', 'Official hospitality'],
  delegation_visit_host: ['استقبال الوفود', 'Hosting delegations'],
  business_trip_abroad: ['زيارة عمل', 'Business trip'],
  formal_invitation: ['الدعوات الرسمية', 'Formal invitations'],
  seating_precedence: ['الجلوس والأسبقية', 'Seating & precedence'],
  gift_question: ['الهدايا الرسمية', 'Official gifts'],
  greeting_titles: ['الألقاب والمخاطبة', 'Titles & address'],
  cultural_briefing: ['ثقافة الأعمال', 'Business culture'],
  plan_review: ['مراجعة خطة', 'Plan review'],
  training_request: ['طلب تدريب', 'Training request'],
  expert_request: ['طلب خبير', 'Expert request'],
  out_of_scope: ['خارج النطاق', 'Out of scope'],
  unsafe: ['غير مناسب', 'Not suitable'],
};

function pick(table: Record<string, [string, string]>, key: string | null | undefined, locale: Loc, fallbackAr: string, fallbackEn: string): string {
  const hit = key ? table[key] : undefined;
  if (hit) return locale === 'ar' ? hit[0] : hit[1];
  return locale === 'ar' ? fallbackAr : fallbackEn;
}

export const orgRoleLabel = (role: string | null | undefined, locale: Loc) => pick(ORG_ROLES, role, locale, 'عضو', 'Member');
export const platformRoleLabel = (role: string | null | undefined, locale: Loc) => pick(PLATFORM_ROLES, role, locale, 'مستخدم', 'User');
export const planLabel = (plan: string | null | undefined, locale: Loc) => pick(PLANS, plan, locale, plan || '', plan || '');
export const intentLabel = (intent: string | null | undefined, locale: Loc) => pick(INTENTS, intent, locale, 'مشروع', 'Project');

/** Arabic counted noun: 1 -> «مقعد واحد», 2 -> «مقعدان», 3-10 -> «٣ مقاعد» (Latin digits), 11+ -> «١١ مقعدًا». */
export function countAr(n: number, forms: { one: string; two: string; few: string; many: string }): string {
  if (n === 1) return forms.one;
  if (n === 2) return forms.two;
  if (n >= 3 && n <= 10) return `${n} ${forms.few}`;
  return `${n} ${forms.many}`;
}

export function countLabel(n: number, locale: Loc, ar: { one: string; two: string; few: string; many: string }, en: { one: string; other: string }): string {
  if (locale === 'ar') return countAr(n, ar);
  return `${n} ${n === 1 ? en.one : en.other}`;
}

export const SEATS = { ar: { one: 'مقعد واحد', two: 'مقعدان', few: 'مقاعد', many: 'مقعدًا' }, en: { one: 'seat', other: 'seats' } };
export const PROJECTS = { ar: { one: 'مشروع واحد', two: 'مشروعان', few: 'مشاريع', many: 'مشروعًا' }, en: { one: 'project', other: 'projects' } };
export const RESULTS = { ar: { one: 'نتيجة واحدة', two: 'نتيجتان', few: 'نتائج', many: 'نتيجة' }, en: { one: 'result', other: 'results' } };
