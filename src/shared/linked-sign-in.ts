/**
 * «حسابٌ واحد» — الدخول بحساب أبل أو قوقل المربوط بحساب وجاهة.
 *
 * أسماء المزوّدَين ونتائج الربط والدخول ورسائلها، يقرؤها الخادم (src/server/auth/identity-links.ts)
 * والواجهة (src/components/auth/LinkedSignIn.tsx) معاً، فلا تختلف رسالةٌ عن سببها. الخادم يرسل
 * رمز النتيجة وحده، والواجهة تعرض رسالته بلغة الصفحة.
 *
 * القاعدة: حساب وجاهة يُنشأ كما هو اليوم (الدخول بقوقل عبر Firebase أو برابط البريد).
 * حساب أبل أو قوقل المربوط لا يُنشئ حساباً أبداً: يربطه صاحب الحساب وهو داخل، ثم يصير
 * باباً آخر إلى الحساب نفسه. هويةٌ غير مربوطة تُرفض بـ«غير مربوط».
 */
export type IdentityProvider = 'google' | 'apple';
export type IdentityLocale = 'ar' | 'en';
export const IDENTITY_PROVIDERS: IdentityProvider[] = ['apple', 'google'];
export const PROVIDER_NAME: Record<IdentityLocale, Record<IdentityProvider, string>> = {
  ar: { apple: 'أبل', google: 'قوقل' },
  en: { apple: 'Apple', google: 'Google' },
};
export const isIdentityProvider = (value: unknown): value is IdentityProvider =>
  value === 'google' || value === 'apple';

export const IDENTITY_OUTCOMES = [
  'continue',
  'signed-in',
  'linked',
  'unlinked',
  'already-linked',
  'not-linked',
  'linked-elsewhere',
  'provider-taken',
  'inactive',
  'reauth-required',
  'session-ended',
  'cancelled',
  'expired',
  'failed',
  'unavailable',
  'demo',
  'admin-excluded',
  'too-many',
] as const;
export type IdentityOutcome = (typeof IDENTITY_OUTCOMES)[number];
export const isIdentityOutcome = (value: unknown): value is IdentityOutcome =>
  (IDENTITY_OUTCOMES as readonly string[]).includes(String(value));

/** نتائج تُقرأ نجاحاً، وما عداها تنبيه. */
export const IDENTITY_SUCCESS: IdentityOutcome[] = ['signed-in', 'linked', 'unlinked', 'already-linked'];

/** الرسالة التي يقرؤها صاحب الحساب. لا تقول إن كان حسابٌ آخر موجوداً ولا لمن هو. */
export function identityMessage(
  outcome: IdentityOutcome,
  provider?: IdentityProvider | null,
  locale: IdentityLocale = 'ar',
): string {
  if (locale === 'en') {
    const name = provider ? PROVIDER_NAME.en[provider] : 'Apple or Google';
    switch (outcome) {
      case 'continue':
        return 'Finishing sign-in…';
      case 'signed-in':
        return `Signed in with ${name}.`;
      case 'linked':
        return `Your ${name} account is now linked. You can use it on the sign-in screen.`;
      case 'unlinked':
        return `Your ${name} account was unlinked. It no longer signs in to your account.`;
      case 'already-linked':
        return `This ${name} account is already linked to your account.`;
      case 'not-linked':
        return `This ${name} account is not linked to any WIJAHA account. Sign in the usual way, then link it from your account page.`;
      case 'linked-elsewhere':
        return `This ${name} account is linked to another WIJAHA account. Unlink it there first.`;
      case 'provider-taken':
        return `Another ${name} account is already linked to yours. Unlink it first.`;
      case 'inactive':
        return 'This account is closed.';
      case 'reauth-required':
        return 'For your security, sign in again, then link within ten minutes.';
      case 'session-ended':
        return 'Your session ended before linking finished. Sign in again and retry.';
      case 'cancelled':
        return `Signing in to ${name} was cancelled. Nothing changed.`;
      case 'expired':
        return 'The request expired. Please try again.';
      case 'unavailable':
        return `Signing in with ${name} is not available here right now.`;
      case 'demo':
        return 'Linking is not available for demo accounts.';
      case 'admin-excluded':
        return 'Administrator accounts sign in the usual way only and cannot be linked.';
      case 'too-many':
        return 'Too many attempts. Try again in a minute.';
      case 'failed':
      default:
        return `We could not verify your ${name} account. Try again, or sign in the usual way.`;
    }
  }
  const name = provider ? PROVIDER_NAME.ar[provider] : 'أبل أو قوقل';
  switch (outcome) {
    case 'continue':
      return 'جارٍ إكمال الدخول…';
    case 'signed-in':
      return `دخلتَ بحساب ${name}.`;
    case 'linked':
      return `رُبط حساب ${name} بحسابك، وصار بإمكانك الدخول به من شاشة الدخول.`;
    case 'unlinked':
      return `أُلغي ربط حساب ${name}، فلن يُدخَل به إلى حسابك بعد الآن.`;
    case 'already-linked':
      return `حساب ${name} هذا مربوطٌ بحسابك من قبل.`;
    case 'not-linked':
      return `حساب ${name} هذا غير مربوط بأي حساب في وجاهة. ادخل بطريقتك المعتادة، ثم اربطه من صفحة حسابك.`;
    case 'linked-elsewhere':
      return `حساب ${name} هذا مربوطٌ بحسابٍ آخر في وجاهة، فلا يُربط بحسابين. ألغِ ربطه من ذلك الحساب أولاً.`;
    case 'provider-taken':
      return `في حسابك حسابُ ${name} آخرُ مربوطٌ من قبل. ألغِ ربطه أولاً لتربط غيره.`;
    case 'inactive':
      return 'هذا الحساب مغلق.';
    case 'reauth-required':
      return 'لحماية حسابك، أعد الدخول ثم اربط خلال عشر دقائق.';
    case 'session-ended':
      return 'انتهت جلستك قبل إتمام الربط. ادخل من جديد ثم أعد الربط.';
    case 'cancelled':
      return `أُلغي الدخول إلى ${name} قبل إتمامه، ولم يتغيّر شيء.`;
    case 'expired':
      return 'انتهت مهلة الطلب. أعد المحاولة.';
    case 'unavailable':
      return `الدخول بحساب ${name} غير متاح هنا الآن.`;
    case 'demo':
      return 'الربط غير متاح لحسابات العرض التجريبي.';
    case 'admin-excluded':
      return 'حساب الإدارة يدخل بطريقته المعتادة فقط، ولا يُربط بحساب أبل أو قوقل.';
    case 'too-many':
      return 'محاولات كثيرة. حاول بعد دقيقة.';
    case 'failed':
    default:
      return `تعذّر التحقق من حسابك لدى ${name}. أعد المحاولة، أو ادخل بطريقتك المعتادة.`;
  }
}

/** تحدّي PKCE الذي يحمله التطبيق، ورمز الإكمال لمرةٍ واحدة: 43 حرفاً base64url. */
export const IDENTITY_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
export const IDENTITY_VERIFIER_PATTERN = /^[A-Za-z0-9._~-]{43,128}$/;

/** مفاتيح sessionStorage التي تنقل الربط بين الصفحة وصفحة الرجوع في التبويب نفسه. */
export const IDENTITY_BIND_STORAGE_KEY = 'wijaha_idp_bind';
export const IDENTITY_TICKET_STORAGE_KEY = 'wijaha_idp_ticket';

/** المسار الذي تنتهي عليه ورقة التطبيق (ASWebAuthenticationSession ‎.https‎، iOS 17.4+). */
export const IDENTITY_APP_DONE_PATH = '/app-handoff/done';
/** اسم معالج الرسائل في تطبيق iPhone، واسم الحدث الذي يعيد به النتيجة إلى الصفحة. */
export const IDENTITY_IOS_HANDLER = 'wijahaIdentity';
export const IDENTITY_IOS_EVENT = 'wijaha-identity';
